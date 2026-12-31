// shortcut: jsPlugins is alpha in oxlint 1.x, if an upgrade breaks it port these visitors to a script that pnpm lint runs.

const CLASS_HELPERS = new Set(["cn", "clsx", "cva", "twMerge"]);
const COPY_ATTRS = new Set(["label", "title", "placeholder", "aria-label", "description"]);
const TOAST_FNS = new Set(["toast", "toastUndo", "toastError"]);

const calleeName = (callee) =>
    callee.type === "Identifier"
        ? callee.name
        : callee.type === "MemberExpression" && callee.object.type === "Identifier"
          ? callee.object.name
          : null;

const isComparison = (n) => n.type === "BinaryExpression" && /^[!=]==?$/.test(n.operator);

function literalText(node) {
    if (node.type === "TemplateElement") return node.value.cooked ?? node.value.raw;
    if ((node.type === "Literal" || node.type === "JSXText") && typeof node.value === "string") return node.value;
}

const isMetaKey = (node, key) =>
    key === "parent" || key === "loc" || key === "range" || (node.type === "Property" && key === "key");

const childValues = (node) =>
    Object.keys(node)
        .filter((key) => !isMetaKey(node, key))
        .flatMap((key) => node[key]);

function strings(node, out = []) {
    if (typeof node?.type !== "string" || isComparison(node)) return out;
    const text = literalText(node);
    if (text !== undefined) out.push({ node, text });
    for (const child of childValues(node)) strings(child, out);
    return out;
}

function classContexts(check) {
    let depth = 0;
    const isClassAttr = (n) => n.name.type === "JSXIdentifier" && n.name.name === "className" && n.value;
    const isHelper = (n) => n.callee.type === "Identifier" && CLASS_HELPERS.has(n.callee.name);
    return {
        JSXAttribute(n) {
            if (!isClassAttr(n)) return;
            if (depth++ === 0) check(strings(n.value), n);
        },
        "JSXAttribute:exit"(n) {
            if (isClassAttr(n)) depth--;
        },
        CallExpression(n) {
            if (!isHelper(n)) return;
            if (depth++ === 0) check(strings({ type: "Args", args: n.arguments }), n);
        },
        "CallExpression:exit"(n) {
            if (isHelper(n)) depth--;
        },
    };
}

const tokens = (text) => text.split(/\s+/).filter(Boolean);
const utility = (token) => token.slice(token.lastIndexOf(":") + 1).replace(/^!/, "");

const tokenRule = (messages, bans) => ({
    meta: { type: "suggestion", messages },
    create(context) {
        return classContexts((parts) => {
            for (const { node, text } of parts) {
                for (const token of tokens(text)) {
                    const ban = bans.find(([re]) => re.test(utility(token)));
                    if (ban) context.report({ node, messageId: ban[1], data: { token } });
                }
            }
        });
    },
});

const UI_WORD = /\b(projects?|habits?)\b/i;

const toastCopy = (arg) =>
    arg.type !== "ObjectExpression"
        ? [arg]
        : arg.properties
              .filter((p) => p.type === "Property" && p.key.type === "Identifier" && p.key.name === "description")
              .map((p) => p.value);

const uiWords = {
    meta: {
        type: "suggestion",
        messages: { word: 'Say "List(s)" / "Routine(s)" in UI copy, not "{{word}}": the user\'s words.' },
    },
    create(context) {
        const check = (node) => {
            for (const part of strings(node)) {
                const match = UI_WORD.exec(part.text);
                if (match) context.report({ node: part.node, messageId: "word", data: { word: match[0] } });
            }
        };
        return {
            JSXText(n) {
                check(n);
            },
            JSXAttribute(n) {
                if (n.name.type === "JSXIdentifier" && COPY_ATTRS.has(n.name.name) && n.value) check(n.value);
            },
            CallExpression(n) {
                if (!TOAST_FNS.has(calleeName(n.callee))) return;
                for (const arg of n.arguments) toastCopy(arg).forEach(check);
            },
        };
    },
};

const noDomTitle = {
    meta: {
        type: "suggestion",
        messages: { title: "Use <Tip> (components/primitives/Tooltip.tsx), not a native title tooltip." },
    },
    create(context) {
        return {
            JSXAttribute(n) {
                if (n.name.type !== "JSXIdentifier" || n.name.name !== "title") return;
                const el = n.parent?.name;
                if (el?.type === "JSXIdentifier" && /^[a-z]/.test(el.name) && el.name !== "iframe")
                    context.report({ node: n, messageId: "title" });
            },
        };
    },
};

const showsFocus = (t) =>
    /(^|:)(focus|focus-visible|focus-within|data-\[highlighted\]):/.test(t) && !t.endsWith("outline-none");

const focusVisible = {
    meta: {
        type: "problem",
        messages: {
            ring: "outline-none removes the focus ring: add a focus-visible: (or focus:) style in the same className / cn().",
        },
    },
    create(context) {
        return classContexts((parts, root) => {
            const all = parts.flatMap((p) => tokens(p.text));
            if (all.some((t) => utility(t) === "outline-none") && !all.some(showsFocus))
                context.report({ node: root, messageId: "ring" });
        });
    },
};

const PALETTE =
    "red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone";
const LADDER =
    "surface-shell | surface-card | surface-item | surface-row | surface-control | surface-dialog | surface-floating, or a panel / app.css token";

const surfaceTokens = tokenRule(
    {
        mono: `"{{token}}": use the surface ladder (${LADDER}).`,
        palette: `"{{token}}": Tailwind palette colour; use an app.css token (${LADDER}).`,
        arbitrary: `"{{token}}": one-off colour; use an app.css token.`,
    },
    [
        [/^(bg|from|to|via|border|ring)-(white|black)(\/|$)/, "mono"],
        [new RegExp(`^(bg|text|border|ring|from|to|via|fill|stroke|shadow)-(${PALETTE})-\\d{2,3}(\\/|$)`), "palette"],
        [/-\[(#|rgba?\(|hsla?\()/, "arbitrary"],
    ],
);

const noLantern = tokenRule({ lantern: '"{{token}}": use an accent token, never --color-lantern.' }, [
    [/color-lantern/, "lantern"],
]);

const noZIndex = tokenRule(
    { z: '"{{token}}": use a .layer-* utility (app.css); only z-0 / z-10 for stacking inside one component.' },
    [[/^-?z-(?!0$|10$)(\d+|\[)/, "z"]],
);

const rule = (message, create) => ({
    meta: { type: "problem", messages: { found: message } },
    create: (context) => create((node) => context.report({ node, messageId: "found" })),
});

const noModuleDb = rule("Call getDbClient(c.env) per request, never at module level.", (report) => {
    let depth = 0;
    const enter = () => depth++;
    const exit = () => depth--;
    return {
        FunctionDeclaration: enter,
        "FunctionDeclaration:exit": exit,
        FunctionExpression: enter,
        "FunctionExpression:exit": exit,
        ArrowFunctionExpression: enter,
        "ArrowFunctionExpression:exit": exit,
        CallExpression(n) {
            if (depth === 0 && n.callee.name === "getDbClient") report(n);
        },
    };
});

const noInlineRls = rule(
    "Compare against rlsUserId (db/schema/columns.ts), never inline current_setting.",
    (report) => ({
        Literal(n) {
            if (typeof n.value === "string" && n.value.includes("current_setting")) report(n);
        },
        TemplateElement(n) {
            if ((n.value.raw ?? "").includes("current_setting")) report(n);
        },
    }),
);

const RAW_IDS = new Set(["userId", "user_id", "email"]);
const isToken = (event) => typeof event?.value !== "string" || /^[a-z0-9_]+$/.test(event.value);
const logShape = rule(
    "A log event is a stable snake_case token and never carries a raw user id or email.",
    (report) => ({
        CallExpression(n) {
            if (n.callee.type !== "MemberExpression" || n.callee.object.name !== "logger") return;
            const [, event, fields] = n.arguments;
            if (!isToken(event)) report(event);
            fields?.properties?.filter((p) => RAW_IDS.has(p.key?.name)).forEach(report);
        },
    }),
);

const noErrMessage = rule('Never show err.message: use toastError(err, "Couldn\'t …").', (report) => ({
    MemberExpression(n) {
        const from = n.object.name ?? n.object.property?.name;
        if (n.property.name === "message" && /^(e|err|error|cause)$|Error$/.test(from)) report(n);
    },
}));

const platformOnly = rule("Platform differences live in app/platform/ only.", (report) => {
    const check = (source) => {
        if (String(source?.value).startsWith("@tauri-apps/")) report(source);
    };
    return {
        ImportDeclaration: (n) => check(n.source),
        ImportExpression: (n) => check(n.source),
        Identifier(n) {
            if (n.name.startsWith("__TAURI")) report(n);
        },
    };
});

const isIcon = (n) =>
    n.type === "JSXElement" && n.openingElement.selfClosing && /^[A-Z]/.test(n.openingElement.name.name);
const names = (a) => a.type === "JSXSpreadAttribute" || /^aria-label(ledby)?$/.test(a.name.name);
const isBlank = (c) => (c.type === "JSXText" && !c.value.trim()) || c.expression?.type === "JSXEmptyExpression";
const iconButtonLabel = rule("An icon-only button needs aria-label and a <Tip>.", (report) => ({
    JSXElement(n) {
        if (n.openingElement.name.name !== "button" || n.openingElement.attributes.some(names)) return;
        const children = n.children.filter((c) => !isBlank(c));
        if (children.length === 1 && isIcon(children[0])) report(n.openingElement);
    },
}));

const noBareToast = rule("Use a toast.* method, toastError or toastUndo, never bare toast().", (report) => ({
    CallExpression(n) {
        if (n.callee.type === "Identifier" && n.callee.name === "toast") report(n);
    },
}));

const noRawInputs = rule("Use the DatePicker, TimePicker or SearchField primitive.", (report) => ({
    JSXOpeningElement(n) {
        if (n.name.name !== "input") return;
        const type = n.attributes.find((a) => a.name?.name === "type");
        if (/^(date|time|search)$/.test(type?.value?.value)) report(n);
    },
}));

const deterministicGeometry = rule("Scene geometry uses @cadence/geometry, not Math.sin / pow.", (report) => ({
    MemberExpression(n) {
        if (n.object.name === "Math" && /^(sin|pow)$/.test(n.property.name)) report(n);
    },
}));

const isKey = (n, key) =>
    n?.type === "BinaryExpression" &&
    /^[!=]==$/.test(n.operator) &&
    n.left.property?.name === "key" &&
    n.right.value === key;
const enterComposing = {
    meta: {
        type: "problem",
        messages: {
            found: "Enter also accepts a Japanese, Chinese or Korean word: return early on e.nativeEvent.isComposing.",
        },
    },
    create(context) {
        const guarded = (node) => {
            for (let n = node.parent; n; n = n.parent)
                if (/Function/.test(n.type) && context.sourceCode.getText(n).includes("isComposing")) return true;
            return false;
        };
        return {
            BinaryExpression(n) {
                if (!isKey(n, "Enter") || isKey(n.parent.right, " ") || guarded(n)) return;
                context.report({ node: n, messageId: "found" });
            },
        };
    },
};

const exportedFunctions = (node) => {
    const d = node.declaration;
    if (d?.type === "FunctionDeclaration") return [d];
    return (d?.declarations ?? [])
        .filter((v) => v.init?.type?.endsWith("FunctionExpression"))
        .map((v) => ({ ...v.init, id: v.id }));
};

function soleCall(fn) {
    if (fn.body?.type !== "BlockStatement") return fn.body;
    const [only, ...rest] = fn.body.body;
    if (!only || rest.length) return null;
    return only.type === "ReturnStatement" ? only.argument : only.expression;
}

function forwards(fn) {
    const call = soleCall(fn);
    if (call?.type !== "CallExpression" || !fn.params.length) return false;
    const args = call.arguments.map((a) => a.name);
    return fn.params.length === args.length && fn.params.every((p, i) => p.name === args[i]);
}

const exportRule = (message, flags) => ({
    meta: { type: "suggestion", messages: { flagged: message } },
    create(context) {
        return {
            ExportNamedDeclaration(node) {
                for (const fn of exportedFunctions(node))
                    if (flags(fn)) context.report({ node: fn.id ?? node, messageId: "flagged" });
            },
        };
    },
});

const commentRule = (message, flags) => ({
    meta: { type: "suggestion", messages: { flagged: message } },
    create(context) {
        return {
            Program() {
                for (const comment of context.sourceCode.getAllComments())
                    if (flags(comment)) context.report({ loc: comment.loc, messageId: "flagged" });
            },
        };
    },
});

const noDocComment = commentRule(
    "No doc comments: let the name and types say it. An outside constraint or `shortcut:` takes `//`.",
    (c) => c.type === "Block" && c.value.startsWith("*"),
);
const shortcutFormat = commentRule(
    "Write `shortcut: <limit>, <when to upgrade>`.",
    (c) => c.value.trim().startsWith("shortcut:") && !/^shortcut: [^,]+, .+/.test(c.value.trim()),
);
const noAndExport = exportRule("A name joined with And does two jobs: export one function per job.", (fn) =>
    /[a-z]And[A-Z]/.test(fn.id?.name ?? ""),
);
const noPassThroughExport = exportRule("Only forwards its arguments: export the callee instead.", forwards);

export default {
    meta: { name: "cadence" },
    rules: {
        "no-doc-comment": noDocComment,
        "shortcut-format": shortcutFormat,
        "no-and-export": noAndExport,
        "no-pass-through-export": noPassThroughExport,
        "ui-words": uiWords,
        "no-dom-title": noDomTitle,
        "focus-visible": focusVisible,
        "surface-tokens": surfaceTokens,
        "no-z-index": noZIndex,
        "no-lantern": noLantern,
        "no-module-db": noModuleDb,
        "no-inline-rls": noInlineRls,
        "log-shape": logShape,
        "no-err-message": noErrMessage,
        "platform-only": platformOnly,
        "icon-button-label": iconButtonLabel,
        "no-bare-toast": noBareToast,
        "no-raw-inputs": noRawInputs,
        "deterministic-geometry": deterministicGeometry,
        "enter-composing": enterComposing,
    },
};
