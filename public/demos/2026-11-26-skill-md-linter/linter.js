/* SKILL.md linter. Runs entirely in the browser. No network. */

const TRIGGER_PATTERNS = [
  /\buse when\b/i,
  /\bwhen the user\b/i,
  /\bwhen you\b/i,
  /\bwhen a\b/i,
  /\bwhen an\b/i,
  /\bif the user\b/i,
  /\bif you\b/i,
  /\bwhenever\b/i,
  /\btriggers? when\b/i,
  /\buse this skill when\b/i,
];

const FILLERS = [
  { re: /\bleverag(?:e|es|ed|ing)\b/i, label: "leverage" },
  { re: /\bdelv(?:e|es|ed|ing)\b/i, label: "delve" },
  { re: /\bit(?:'s| is) important to note\b/i, label: "it's important to note" },
  { re: /\brobust solutions?\b/i, label: "robust solution" },
  { re: /\bbest practices\b/i, label: "best practices" },
  { re: /\bseamless(?:ly)?\b/i, label: "seamless" },
  { re: /\bcutting[- ]edge\b/i, label: "cutting-edge" },
  { re: /\bempower(?:s|ed|ing|ment)?\b/i, label: "empower" },
  { re: /\band so on\b/i, label: "and so on" },
  { re: /\bvarious things\b/i, label: "various things" },
  { re: /\bmake it better\b/i, label: "make it better" },
  { re: /\bas needed\b/i, label: "as needed" },
  { re: /\butili[sz]e[sd]?\b/i, label: "utilize" },
  { re: /\bsynerg(?:y|ies|ize|ise)\b/i, label: "synergy" },
  { re: /\bgoing forward\b/i, label: "going forward" },
  { re: /\bat the end of the day\b/i, label: "at the end of the day" },
  { re: /\bcircle back\b/i, label: "circle back" },
  { re: /\bmove the needle\b/i, label: "move the needle" },
  { re: /\blow-hanging fruit\b/i, label: "low-hanging fruit" },
  { re: /\bin today'?s world\b/i, label: "in today's world" },
  { re: /\bunlock(?:s|ed|ing)?\b/i, label: "unlock" },
  { re: /\btbd\b/i, label: "TBD" },
  { re: /\btodo\b/i, label: "TODO" },
  { re: /\blorem ipsum\b/i, label: "lorem ipsum" },
  { re: /\betc\.?\b/i, label: "etc" },
];

const SECRET_RULES = [
  { re: /\bsk-[A-Za-z0-9_-]{12,}\b/, label: "API key" },
  { re: /\bAKIA[0-9A-Z]{16}\b/, label: "AWS access key" },
  { re: /\bghp_[A-Za-z0-9]{20,}\b/, label: "GitHub token" },
  { re: /\bgithub_pat_[A-Za-z0-9_]{16,}\b/, label: "GitHub token" },
  { re: /\bxox[baprs]-[A-Za-z0-9-]{10,}/, label: "Slack token" },
  { re: /\bAIza[0-9A-Za-z\-_]{20,}\b/, label: "Google API key" },
  { re: /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/, label: "private key" },
  { re: /\beyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{8,}/, label: "JWT" },
  {
    re: /\bapi[_-]?key\b\s*[:=]\s*(?:["'][^"'\n]{8,}["']|[A-Za-z0-9_\-+/]{12,})/i,
    label: "API key",
  },
  {
    re: /\bpassword\b\s*[:=]\s*(?:["'][^"'\n]{8,}["']|[A-Za-z0-9_\-+/]{12,})/i,
    label: "password",
  },
  {
    re: /\b(?:secret|passwd)\b\s*[:=]\s*(?:["'][^"'\n]{8,}["']|[A-Za-z0-9_\-+/]{12,})/i,
    label: "secret",
  },
  {
    re: /\btoken\b\s*[:=]\s*(?:["'][^"'\n]{8,}["']|[A-Za-z0-9_\-+/]{12,})/i,
    label: "token",
  },
];

const GOOD_EXAMPLE = `---
name: review-pull-request
description: Use when the user asks to review a pull request, check a diff, or look for bugs before merge. Read the diff and list findings by severity with a concrete fix.
---

# Review a pull request

## Steps

1. Read the title, the description, and the full diff.
2. Note the intended behavior and which files changed.
3. Check error handling, tests, and edge cases in the changed lines.
4. Write each finding as severity, file, and a one-line fix.
5. End with a merge recommendation: approve, comment, or request changes.
`;

const BAD_EXAMPLE = `---
name: Helpful Skill
description: This skill will leverage best practices to unlock seamless workflows and empower agents to do various things and make it better as needed. It is important to note that you should utilize cutting-edge techniques and delve into the problem. This text rambles past the character budget so length and filler both fail. Agents never learn the right moment to run it, because the text names no user request. Extra synergy, a robust solution, and more vague advice push the count over the limit.
---

# Helpful Skill

This is a robust solution. Follow best practices and so on.

api_key = "demo-placeholder-key"
password = "not-a-real-password"

TBD
`;

function parseSkill(text) {
  const src = String(text)
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");
  const lines = src.split("\n");
  const started = (lines[0] || "").trim() === "---";
  if (!started) {
    return { started: false, closed: false, data: {}, body: src };
  }
  let end = -1;
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].trim() === "---") {
      end = i;
      break;
    }
  }
  if (end === -1) {
    return { started: true, closed: false, data: {}, body: src };
  }
  return {
    started: true,
    closed: true,
    data: parseYaml(lines.slice(1, end).join("\n")),
    body: lines.slice(end + 1).join("\n"),
  };
}

function parseYaml(block) {
  const lines = block.split("\n");
  const data = {};
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const match = line.match(/^([A-Za-z][A-Za-z0-9_-]*)\s*:\s*(.*)$/);
    if (!match) continue;
    const key = match[1];
    const rest = match[2].trim();
    if (/^[>|][+-]?$/.test(rest)) {
      const fold = rest.startsWith(">");
      const parts = [];
      while (i + 1 < lines.length && /^[ \t]/.test(lines[i + 1])) {
        i += 1;
        parts.push(lines[i].trim());
      }
      // Folded scalars (>) join lines with spaces. Literal scalars (|)
      // keep each line, including the spaces between words.
      data[key] = fold
        ? parts.join(" ").replace(/[ \t]+/g, " ").trim()
        : parts.join("\n").trim();
      continue;
    }
    const parts = [unquote(rest)];
    const closedQuote = /^(['"]).*\1$/.test(rest);
    if (!closedQuote) {
      while (i + 1 < lines.length && /^[ \t]+\S/.test(lines[i + 1])) {
        const next = lines[i + 1].trim();
        if (next.startsWith("#")) break;
        i += 1;
        parts.push(next);
      }
    }
    data[key] = parts.filter((part) => part !== "").join(" ").replace(/[ \t]+/g, " ").trim();
  }
  return data;
}

function unquote(value) {
  const trimmed = value.trim();
  if (trimmed.length >= 2) {
    const open = trimmed[0];
    const close = trimmed[trimmed.length - 1];
    if ((open === '"' && close === '"') || (open === "'" && close === "'")) {
      return trimmed.slice(1, -1).trim();
    }
  }
  return trimmed;
}

function clip(value) {
  const one = String(value).replace(/\s+/g, " ").trim();
  if (one.length <= 42) return one;
  return one.slice(0, 39) + "…";
}

function countBodyLines(body) {
  if (!body || body.trim() === "") return 0;
  return body.replace(/\n$/, "").split("\n").length;
}

function findHits(text, rules) {
  const hits = [];
  for (let i = 0; i < rules.length; i += 1) {
    const rule = rules[i];
    const match = rule.re.exec(text);
    if (match) hits.push({ label: rule.label, index: match.index });
  }
  hits.sort((a, b) => a.index - b.index);
  const seen = new Set();
  const unique = [];
  for (let i = 0; i < hits.length; i += 1) {
    if (seen.has(hits[i].label)) continue;
    seen.add(hits[i].label);
    unique.push(hits[i].label);
  }
  return unique;
}

function checkFrontmatter(parsed) {
  if (!parsed.started) {
    return {
      pass: false,
      detail: "Start the file with --- YAML frontmatter that includes name and description.",
    };
  }
  if (!parsed.closed) {
    return {
      pass: false,
      detail: "Close the frontmatter with a second --- line, then write the skill body.",
    };
  }
  const name = parsed.data.name == null ? "" : String(parsed.data.name).trim();
  const description =
    parsed.data.description == null ? "" : String(parsed.data.description).trim();
  if (!name) {
    return {
      pass: false,
      detail: "Add a name field in kebab-case, like review-pull-request.",
    };
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) {
    return {
      pass: false,
      detail: `Rename “${clip(name)}” to kebab-case, like review-pull-request.`,
    };
  }
  if (!description) {
    return {
      pass: false,
      detail: "Add a description field that says what this skill does.",
    };
  }
  return { pass: true, detail: `name: ${name}` };
}

function checkWhen(description) {
  if (!description) {
    return {
      pass: false,
      detail: "Say when to run it. Start the description with “Use when the user…”.",
    };
  }
  for (let i = 0; i < TRIGGER_PATTERNS.length; i += 1) {
    if (TRIGGER_PATTERNS[i].test(description)) {
      return {
        pass: true,
        detail: "Description tells an agent when to trigger this skill.",
      };
    }
  }
  return {
    pass: false,
    detail: "Say when to run it. Start the description with “Use when the user…”.",
  };
}

function checkLength(description) {
  if (!description) {
    return {
      pass: false,
      detail: "Add a description and keep it under 300 characters.",
    };
  }
  const length = [...description].length;
  if (length > 300) {
    return {
      pass: false,
      detail: `Cut the description from ${length} to 300 characters or fewer.`,
    };
  }
  return {
    pass: true,
    detail: `Description is ${length} characters (limit 300).`,
  };
}

function checkBody(lines) {
  if (lines === 0) {
    return {
      pass: false,
      detail: "Add the skill body under the frontmatter and keep it under 500 lines.",
    };
  }
  if (lines > 500) {
    return {
      pass: false,
      detail: `Shorten the body from ${lines} lines to 500 or fewer.`,
    };
  }
  const noun = lines === 1 ? "line" : "lines";
  return { pass: true, detail: `Body is ${lines} ${noun} (limit 500).` };
}

function bulletsInStepsSection(body) {
  const lines = body.split("\n");
  let best = 0;
  let count = 0;
  let active = false;
  let sectionLevel = 0;
  function close() {
    if (active) best = Math.max(best, count);
    active = false;
    count = 0;
  }
  for (let i = 0; i < lines.length; i += 1) {
    const heading = lines[i].match(/^(#{1,4})[ \t]+(.*)$/);
    if (heading) {
      const level = heading[1].length;
      const isSteps = /\b(steps|workflow|procedure|instructions)\b/i.test(heading[2]);
      if (active && level <= sectionLevel) close();
      if (!active && isSteps) {
        active = true;
        sectionLevel = level;
        count = 0;
      }
      continue;
    }
    if (active && /^[ \t]*[-*+][ \t]+\S/.test(lines[i])) count += 1;
  }
  close();
  return best;
}

function checkSteps(body) {
  const numbered = body.match(/^[ \t]*\d{1,2}[.)][ \t]+\S/gm);
  if (numbered && numbered.length >= 2) {
    return { pass: true, detail: `Found ${numbered.length} numbered steps.` };
  }
  const labeled = body.match(/^[ \t]*step[ \t]+\d{1,2}[ \t]*[:.)-][ \t]+\S/gim);
  if (labeled && labeled.length >= 2) {
    return { pass: true, detail: `Found ${labeled.length} labeled steps.` };
  }
  const bullets = bulletsInStepsSection(body);
  if (bullets >= 2) {
    return {
      pass: true,
      detail: `Found ${bullets} steps under a steps heading.`,
    };
  }
  return {
    pass: false,
    detail: "Add a numbered list of at least two concrete steps.",
  };
}

function listPhrase(labels) {
  const shown = labels.slice(0, 3).map((label) => `“${label}”`);
  if (labels.length > 3) {
    return `${shown.join(", ")}, +${labels.length - 3} more`;
  }
  if (labels.length === 1) return shown[0];
  if (labels.length === 2) return `${shown[0]} and ${shown[1]}`;
  return `${shown[0]}, ${shown[1]}, and ${shown[2]}`;
}

function checkFiller(text, empty) {
  if (empty) return { pass: true, detail: "Nothing to flag yet." };
  const hits = findHits(text, FILLERS);
  if (hits.length === 0) return { pass: true, detail: "No vague filler phrases found." };
  return {
    pass: false,
    detail: `Drop filler (${listPhrase(hits)}). Say the concrete action.`,
  };
}

function checkSecrets(text, empty) {
  if (empty) return { pass: true, detail: "Nothing to flag yet." };
  const hits = findHits(text, SECRET_RULES);
  if (hits.length === 0) {
    return { pass: true, detail: "No API keys, tokens, or passwords found." };
  }
  return {
    pass: false,
    detail: `Remove secret-looking strings (${listPhrase(hits)}).`,
  };
}

function lintSkill(text) {
  const raw = String(text == null ? "" : text);
  const empty = raw.trim() === "";
  const parsed = parseSkill(raw);
  const description =
    parsed.closed && parsed.data.description != null
      ? String(parsed.data.description).trim()
      : "";
  const bodyLines = countBodyLines(parsed.closed ? parsed.body : parsed.body);
  const checks = [
    { id: "frontmatter", title: "YAML frontmatter", ...checkFrontmatter(parsed) },
    { id: "when", title: "When to use it", ...checkWhen(description) },
    { id: "length", title: "Description length", ...checkLength(description) },
    { id: "body", title: "Body length", ...checkBody(empty ? 0 : bodyLines) },
    { id: "steps", title: "Concrete steps", ...checkSteps(parsed.body || "") },
    { id: "filler", title: "No vague filler", ...checkFiller(raw, empty) },
    { id: "secrets", title: "No secrets", ...checkSecrets(raw, empty) },
  ];
  const passed = checks.filter((check) => check.pass).length;
  const total = checks.length;
  const score = Math.round((passed / total) * 100);
  let summary = `${passed} of ${total} checks passed.`;
  if (empty) {
    summary += " Paste a skill, or load an example.";
  } else if (score === 100) {
    summary += " An agent can tell when to run this and what to do.";
  } else if (score >= 80) {
    summary += " Close. Fix the failed checks so an agent will trigger it.";
  } else {
    summary += " An agent would likely skip this or drift off the steps.";
  }
  return {
    score,
    passed,
    total,
    empty,
    summary,
    bodyLines: empty ? 0 : bodyLines,
    descriptionLength: description ? [...description].length : null,
    checks,
  };
}

function boot() {
  const textarea = document.getElementById("skill");
  const scoreEl = document.getElementById("score");
  const summaryEl = document.getElementById("summary");
  const checksEl = document.getElementById("checks");
  const metaEl = document.getElementById("meta");
  const loadGood = document.getElementById("load-good");
  const loadBad = document.getElementById("load-bad");
  const clearBtn = document.getElementById("clear");
  if (!textarea || !scoreEl || !summaryEl || !checksEl) return;

  let timer = 0;

  function render() {
    const result = lintSkill(textarea.value);
    scoreEl.textContent = String(result.score);
    scoreEl.className = "score";
    if (result.score >= 80) scoreEl.classList.add("is-high");
    else if (result.score >= 40) scoreEl.classList.add("is-mid");
    else scoreEl.classList.add("is-low");
    summaryEl.textContent = result.summary;
    const block = document.getElementById("score-block");
    if (block) {
      block.setAttribute(
        "aria-label",
        `${result.score} out of 100. ${result.summary}`
      );
    }
    checksEl.replaceChildren();
    for (let i = 0; i < result.checks.length; i += 1) {
      const check = result.checks[i];
      const item = document.createElement("li");
      item.className = check.pass ? "check pass" : "check fail";
      const pill = document.createElement("span");
      pill.className = check.pass ? "pill pass" : "pill fail";
      pill.textContent = check.pass ? "Pass" : "Fail";
      const copy = document.createElement("div");
      const title = document.createElement("h3");
      title.textContent = check.title;
      const detail = document.createElement("p");
      detail.textContent = check.detail;
      copy.append(title, detail);
      item.append(pill, copy);
      checksEl.append(item);
    }
    if (metaEl) {
      if (result.empty) {
        metaEl.textContent = "Lints as you type. Nothing leaves this browser.";
      } else {
        const desc =
          result.descriptionLength == null
            ? "description missing"
            : `description ${result.descriptionLength} characters`;
        metaEl.textContent = `Body ${result.bodyLines} lines · ${desc} · nothing leaves this browser.`;
      }
    }
  }

  function schedule() {
    window.clearTimeout(timer);
    timer = window.setTimeout(render, 40);
  }

  function load(text) {
    textarea.value = text;
    textarea.setSelectionRange(0, 0);
    textarea.focus();
    render();
  }

  textarea.addEventListener("input", schedule);
  if (loadGood) loadGood.addEventListener("click", () => load(GOOD_EXAMPLE));
  if (loadBad) loadBad.addEventListener("click", () => load(BAD_EXAMPLE));
  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      textarea.value = "";
      textarea.focus();
      render();
    });
  }
  render();
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
}
