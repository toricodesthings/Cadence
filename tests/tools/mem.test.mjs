import assert from "node:assert/strict";
import test from "node:test";
import {
    byAllocator,
    descendants,
    diff,
    heapTop,
    median,
    parseSmaps,
    processType,
    summarise,
} from "../../tools/mem.mjs";

test("reads PSS and private memory, not RSS or SwapPss", () => {
    const rollup = "Rss:  900 kB\nPss:  500 kB\nPrivate_Clean:  100 kB\nPrivate_Dirty:  200 kB\nSwapPss:  7 kB\n";
    assert.deepEqual(parseSmaps(rollup), { pss: 500, private: 300 });
});

test("names a process by Chrome's type, else its executable", () => {
    assert.equal(processType("/opt/google/chrome/chrome\0--type=renderer\0--lang=en"), "renderer");
    assert.equal(processType("/opt/google/chrome/chrome --type=renderer --top-chrome-webui"), "chrome-ui");
    assert.equal(processType("/opt/google/chrome/chrome --user-data-dir=/x/y"), "chrome");
    assert.equal(processType("/home/a/My Portfolio/target/cadence-desktop\0"), "cadence-desktop");
});

test("sums only the app's own tree, by type, in MiB", () => {
    const processes = [
        { pid: 3, ppid: 2, type: "renderer", pss: 1024, private: 512 },
        { pid: 1, ppid: 0, type: "init", pss: 9000, private: 9000 },
        { pid: 2, ppid: 1, type: "chrome", pss: 2048, private: 1024 },
        { pid: 4, ppid: 3, type: "renderer", pss: 1024, private: 512 },
    ];
    assert.deepEqual(summarise(descendants(processes, 2)), {
        total: 4,
        private: 2,
        "type.chrome": 2,
        "type.renderer": 2,
        processes: 3,
    });
});

test("takes the median per metric, counting an absent one as zero", () => {
    const runs = [{ idle: { total: 10, gpu: 4 } }, { idle: { total: 30 } }, { idle: { total: 20, gpu: 6 } }];
    assert.deepEqual(median(runs), { idle: { total: 20, gpu: 4 } });
});

test("diffs two results, keeping a metric only one of them has", () => {
    assert.deepEqual(diff({ idle: { total: 10 } }, { idle: { total: 8, gpu: 1 } }), [
        { checkpoint: "idle", metric: "total", base: 10, next: 8, delta: -2 },
        { checkpoint: "idle", metric: "gpu", base: 0, next: 1, delta: 1 },
    ]);
});

test("groups a heap snapshot by constructor, else node type", () => {
    const mib = 1024 * 1024;
    const snapshot = {
        snapshot: { meta: { node_fields: ["type", "name", "self_size"], node_types: [["object", "string"]] } },
        nodes: [0, 0, mib, 1, 1, 3 * mib, 0, 0, mib],
        strings: ["Task", "hello"],
    };
    assert.deepEqual(heapTop(snapshot), [
        { name: "(string)", count: 1, MiB: 3 },
        { name: "Task", count: 2, MiB: 2 },
    ]);
});

test("sums top-level allocators per process name, in MiB", () => {
    const dump = (pid, allocators) => ({ pid, name: "periodic_interval", args: { dumps: { allocators } } });
    const size = (mib) => ({ attrs: { size: { value: (mib * 1024 * 1024).toString(16) } } });
    const named = (pid) => ({ pid, name: "process_name", args: { name: "Renderer" } });
    const events = [
        named(1),
        named(2),
        dump(1, { v8: size(2), "v8/heap": size(2), tiny: size(0), bare: {} }),
        dump(2, { v8: size(3) }),
    ];
    assert.deepEqual(byAllocator(events), { "alloc.Renderer.v8": 5 });
});
