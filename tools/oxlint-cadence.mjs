// shortcut: jsPlugins is alpha in oxlint 1.x; if an upgrade breaks it, port these visitors to scripts/check-ui.mjs.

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

function strings(node, out = []) {
    if (!node || typeof node !== "object" || isComparison(node)) return out;
    if (node.type === "Literal" && typeof node.value === "string") out.push({ node, text: node.value });
    else if (node.type === "TemplateElement") out.push({ node, text: node.value.cooked ?? node.value.raw });
    else if (node.type === "JSXText") out.push({ node, text: node.value });
    for (const key in node) {
        if (key === "parent" || key === "loc" || key === "range") continue;
        if (node.type === "Property" && key === "key") continue;
        const child = node[key];
        if (Array.isArray(child)) for (const c of child) strings(c, out);
        else if (child && typeof child.type === "string") strings(child, out);
    }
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

const uiWords = {
    meta: {
        type: "suggestion",
        messages: { word: 'Say "List(s)" / "Routine(s)" in UI copy, not "{{word}}": the user\'s words (law 7).' },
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
                for (const arg of n.arguments) {
                    if (arg.type !== "ObjectExpression") check(arg);
                    else
                        for (const p of arg.properties)
                            if (p.type === "Property" && p.key.type === "Identifier" && p.key.name === "description")
                                check(p.value);
                }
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
// A variable event is left to review; a literal one must be snake_case.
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

export default {
    meta: { name: "cadence" },
    rules: {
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
    },
};
