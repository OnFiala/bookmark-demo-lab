"use strict";

var PRESETS = {
  node: {
    stackLine: "Node.js and TypeScript (ESM).",
    install: "npm ci",
    dev: "npm run dev",
    test: "npm test",
    lint: "npm run lint",
    style: [
      "TypeScript strict. Do not use `any` unless a comment says why.",
      "ESM only (`import` / `export`). Never `require`.",
      "Explicit return types on exported functions. Prefer named exports.",
      "2-space indent. Format with Prettier. Do not add a dependency the standard library already covers.",
    ],
    agreement: [
      "Match the existing module style.",
      "Do not hand-edit generated output in `dist/` or `build/`.",
    ],
  },
  python: {
    stackLine: "Python 3.",
    install: "python -m pip install -r requirements.txt",
    dev: "python -m app",
    test: "pytest",
    lint: "ruff check .",
    style: [
      "Follow PEP 8. Format with Ruff or Black. Type hints on every public function.",
      "4-space indent. Keep lines near 88 characters.",
      "Use `pathlib` instead of `os.path`. Prefer dataclasses for plain data.",
      "Raise specific exceptions. Never use a bare `except:`.",
    ],
    agreement: [
      "Use a virtual environment. Do not install packages globally.",
      "Run tools as `python -m ...` so the active environment is the one that runs.",
    ],
  },
  static: {
    stackLine: "Static HTML, CSS, and JavaScript. No framework and no build step.",
    install: "",
    dev: "python3 -m http.server 8080",
    test: "Open index.html at desktop width and at 390px",
    lint: "",
    style: [
      "Vanilla HTML, CSS, and JavaScript. Do not add a bundler or framework.",
      "Use semantic elements. Every control has a visible label.",
      "Mobile-first CSS. Touch targets at least 44px. Honor `prefers-reduced-motion`.",
      "No remote fonts, CDNs, analytics, or other network calls.",
    ],
    agreement: [
      "Do not add a bundler, framework, or `package.json` unless the user asks.",
      "Check the layout at a desktop width and at a narrow phone width.",
    ],
  },
};

var GUARDRAILS = [
  {
    id: "guard-secrets",
    rule: "Never read, print, log, or commit secrets (API keys, tokens, passwords, `.env` files, private keys). If a task needs a credential, stop and ask.",
  },
  {
    id: "guard-force",
    rule: "Never force-push (`git push --force` or `--force-with-lease`) and never rewrite history on `main` or any shared branch.",
  },
  {
    id: "guard-delete",
    rule: "Never delete files, directories, branches, or data without asking first. Name the path and wait for a yes.",
  },
];

var SHELL_START =
  /^(npm|pnpm|yarn|bun|npx|pytest|python3?|pip|make|cargo|go|dotnet|uv|ruff|tox|nox)\b/;

var currentMarkdown = "";

var form = document.getElementById("builder");
var sheet = document.getElementById("sheet");
var source = document.getElementById("source");
var statusNode = document.getElementById("status");
var tabPreview = document.getElementById("tab-preview");
var tabSource = document.getElementById("tab-source");

function $(id) {
  return document.getElementById(id);
}

function selectedStack() {
  var chosen = document.querySelector('input[name="stack"]:checked');
  return chosen ? chosen.value : "node";
}

function applyPreset(id) {
  var preset = PRESETS[id];
  if (!preset) return;
  $("install-command").value = preset.install;
  $("dev-command").value = preset.dev;
  $("test-command").value = preset.test;
  $("lint-command").value = preset.lint;
  $("style-rules").value = preset.style.join("\n");
  render();
}

function oneLine(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim();
}

function commandText(value) {
  return String(value || "").replace(/^\s+|\s+$/g, "");
}

function codeSpan(value) {
  var runs = value.match(/`+/g) || [];
  var longest = 0;
  for (var i = 0; i < runs.length; i++) {
    if (runs[i].length > longest) longest = runs[i].length;
  }
  var fence = "";
  for (var n = 0; n < longest + 1; n++) fence += "`";
  var pad = longest > 0 ? " " : "";
  return fence + pad + value + pad + fence;
}

function paragraph(value) {
  return oneLine(value)
    .replace(/^[-*]\s+/, "")
    .replace(/^#+\s*/, "");
}

function splitRules(value) {
  return String(value || "")
    .split(/\n+/)
    .map(function (line) {
      return line.trim().replace(/^[-*]\s+/, "");
    })
    .filter(Boolean);
}

function verificationLine(test) {
  if (!test) {
    return "No test command is set. Ask the user how to verify a change.";
  }
  if (!SHELL_START.test(test)) {
    var shown = test.replace(/\.$/, "");
    if (/[`*_\[\]]|\s{2,}/.test(shown)) {
      return "Before you finish: " + codeSpan(shown) + ".";
    }
    return "Before you finish: " + shown + ".";
  }
  return "Run the test command before you finish. If it fails, fix the failure or say why you could not.";
}

function buildMarkdown() {
  var preset = PRESETS[selectedStack()] || PRESETS.node;
  var name = paragraph($("project-name").value) || "this project";
  var goal = paragraph($("goal").value);
  var lines = ["# AGENTS.md", "", "Instructions for coding agents working in **" + name + "**.", ""];

  if (goal) {
    lines.push(goal, "");
  }

  lines.push("## Stack", "", preset.stackLine, "", "## Commands", "");

  var commands = [
    ["Install", commandText($("install-command").value)],
    ["Dev", commandText($("dev-command").value)],
    ["Test", commandText($("test-command").value)],
    ["Lint", commandText($("lint-command").value)],
  ].filter(function (pair) {
    return pair[1];
  });

  if (!commands.length) {
    lines.push("No commands set.", "");
  } else {
    commands.forEach(function (pair) {
      lines.push("- **" + pair[0] + ":** " + codeSpan(pair[1]));
    });
    lines.push("");
  }

  lines.push(verificationLine(commandText($("test-command").value)), "", "## Never do", "");

  var nevers = GUARDRAILS.filter(function (guard) {
    return $(guard.id).checked;
  }).map(function (guard) {
    return guard.rule;
  });
  nevers = nevers.concat(splitRules($("never-extra").value));

  if (!nevers.length) {
    lines.push("No guardrails selected. Add at least one before handing this file to an agent.", "");
  } else {
    nevers.forEach(function (rule) {
      lines.push("- " + rule);
    });
    lines.push("");
  }

  lines.push("## Code style", "");
  var style = splitRules($("style-rules").value);
  if (!style.length) {
    lines.push("No style rules yet.", "");
  } else {
    style.forEach(function (rule) {
      lines.push("- " + rule);
    });
    lines.push("");
  }

  lines.push("## Working agreement", "");
  preset.agreement.forEach(function (rule) {
    lines.push("- " + rule);
  });
  lines.push("");

  return lines.join("\n");
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function splitCodeSpans(value) {
  var parts = [];
  var textStart = 0;
  var i = 0;

  while (i < value.length) {
    if (value.charAt(i) !== "`") {
      i += 1;
      continue;
    }
    var open = i;
    while (i < value.length && value.charAt(i) === "`") i += 1;
    var fence = value.slice(open, i);
    var found = -1;
    var search = i;
    while (search < value.length) {
      var idx = value.indexOf(fence, search);
      if (idx === -1) break;
      var gluedBefore = idx > 0 && value.charAt(idx - 1) === "`";
      var gluedAfter = idx + fence.length < value.length && value.charAt(idx + fence.length) === "`";
      if (!gluedBefore && !gluedAfter) {
        found = idx;
        break;
      }
      search = idx + 1;
    }
    if (found === -1) {
      i = open + 1;
      continue;
    }
    if (open > textStart) parts.push({ type: "text", text: value.slice(textStart, open) });
    var content = value.slice(i, found);
    if (
      content.length >= 2 &&
      content.charAt(0) === " " &&
      content.charAt(content.length - 1) === " " &&
      content.trim() !== ""
    ) {
      content = content.slice(1, -1);
    }
    parts.push({ type: "code", text: content });
    i = found + fence.length;
    textStart = i;
  }

  if (textStart < value.length) parts.push({ type: "text", text: value.slice(textStart) });
  if (!parts.length) parts.push({ type: "text", text: value });
  return parts;
}

function inline(value) {
  return splitCodeSpans(value)
    .map(function (part) {
      if (part.type === "code") return "<code>" + escapeHtml(part.text) + "</code>";
      return escapeHtml(part.text).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    })
    .join("");
}

function renderMarkdown(markdown) {
  var html = [];
  var list = null;

  function flush() {
    if (!list) return;
    html.push("<ul>" + list.join("") + "</ul>");
    list = null;
  }

  markdown.split("\n").forEach(function (line) {
    if (!line.trim()) {
      flush();
      return;
    }
    var heading = /^(#{1,3}) (.+)$/.exec(line);
    if (heading) {
      flush();
      var level = heading[1].length;
      html.push('<h' + (level + 1) + ' class="doc-h' + level + '">' + inline(heading[2]) + "</h" + (level + 1) + ">");
      return;
    }
    var item = /^- (.+)$/.exec(line);
    if (item) {
      list = list || [];
      list.push("<li>" + inline(item[1]) + "</li>");
      return;
    }
    flush();
    html.push("<p>" + inline(line) + "</p>");
  });

  flush();
  return html.join("");
}

function render() {
  currentMarkdown = buildMarkdown();
  sheet.innerHTML = renderMarkdown(currentMarkdown);
  source.textContent = currentMarkdown;
}

function setStatus(message) {
  statusNode.textContent = message;
}

function showTab(name) {
  var previewOn = name === "preview";
  sheet.hidden = !previewOn;
  source.hidden = previewOn;
  tabPreview.classList.toggle("is-on", previewOn);
  tabSource.classList.toggle("is-on", !previewOn);
  tabPreview.setAttribute("aria-selected", previewOn ? "true" : "false");
  tabSource.setAttribute("aria-selected", previewOn ? "false" : "true");
}

function fallbackCopy(text) {
  var area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.top = "0";
  area.style.left = "0";
  area.style.width = "2em";
  area.style.height = "2em";
  area.style.padding = "0";
  area.style.border = "0";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.focus();
  area.select();
  area.setSelectionRange(0, area.value.length);
  var ok = false;
  try {
    ok = document.execCommand("copy");
  } catch (error) {
    ok = false;
  }
  area.remove();
  if (!ok) {
    showTab("source");
    var range = document.createRange();
    range.selectNodeContents(source);
    var selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }
  return ok;
}

function copyMarkdown() {
  var text = currentMarkdown;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(
      function () {
        setStatus("Copied AGENTS.md.");
      },
      function () {
        setStatus(fallbackCopy(text) ? "Copied AGENTS.md." : "Select the Markdown tab and copy it from there.");
      }
    );
    return;
  }
  setStatus(fallbackCopy(text) ? "Copied AGENTS.md." : "Select the Markdown tab and copy it from there.");
}

function downloadMarkdown() {
  var blob = new Blob([currentMarkdown], { type: "text/markdown;charset=utf-8" });
  var url = URL.createObjectURL(blob);
  var link = document.createElement("a");
  link.href = url;
  link.download = "AGENTS.md";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(function () {
    URL.revokeObjectURL(url);
  }, 1500);
  setStatus("Download started — AGENTS.md.");
}

form.addEventListener("submit", function (event) {
  event.preventDefault();
});

form.addEventListener("input", function (event) {
  render();
  if (!event.target || event.target.name !== "stack") {
    setStatus("Updates as you type.");
  }
});

function fillStack(input) {
  applyPreset(input.value);
  var label = input.value === "node" ? "Node / TS" : input.value === "python" ? "Python" : "Static web";
  setStatus(label + " defaults filled.");
}

document.querySelectorAll('input[name="stack"]').forEach(function (input) {
  input.addEventListener("change", function () {
    fillStack(input);
  });
  input.addEventListener("click", function () {
    fillStack(input);
  });
});

$("copy-btn").addEventListener("click", copyMarkdown);
$("download-btn").addEventListener("click", downloadMarkdown);
tabPreview.addEventListener("click", function () {
  showTab("preview");
});
tabSource.addEventListener("click", function () {
  showTab("source");
});

applyPreset(selectedStack());
