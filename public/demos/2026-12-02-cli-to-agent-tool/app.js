const GIT_COMMIT_HELP = `NAME
       git-commit - Record changes to the repository

SYNOPSIS
       git commit [-a | --interactive] [-v] [-m <msg>] [--amend]
                  [--author=<author>] [--date=<date>] [--cleanup=<mode>]
                  [--] [<pathspec>...]

DESCRIPTION
       Create a new commit containing the current contents of the index
       and a log message that describes the changes.

OPTIONS
       -a, --all
           Automatically stage files that have been modified or deleted.

       -m <msg>, --message=<msg>
           Use <msg> as the commit message.

       --amend
           Replace the tip of the current branch with a new commit.

       --author=<author>
           Override the commit author. Format is a name and an email.

       --date=<date>
           Override the author date used in the commit.

       --cleanup=<mode>
           How to tidy the message. One of: strip, whitespace, verbatim, scissors, default.

       -v, --verbose
           Show the diff in the commit message template.

       --dry-run
           Show what would be committed without creating a commit.
`;

const CURL_HELP = `Usage: curl [options...] <url>
Transfer a URL. Send or receive data from a server.

-d, --data <data>           HTTP POST data, sent as form-urlencoded
-H, --header <header>       Extra header to include. Repeatable.
-X, --request <method>      Request method (GET, POST, PUT, PATCH, DELETE)
-o, --output <file>         Write the body to a file instead of stdout
-L, --location              Follow redirects
-s, --silent                Silent mode, without a progress meter
-k, --insecure              Allow insecure TLS connections
-u, --user <user:password>  Server user and password
-A, --user-agent <name>     User-Agent string to send
--url <url>                 URL to work with
--retry <num>               Retry the request this many times
--max-time <seconds>        Maximum time in seconds for the transfer
-I, --head                  Fetch headers only
`;

const GENERIC_POSITIONALS = new Set([
  "option",
  "options",
  "arg",
  "args",
  "argument",
  "arguments",
  "flag",
  "flags",
]);

function tidy(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function cleanHelp(raw) {
  return String(raw || "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\t/g, "    ")
    .replace(/.\x08/g, "")
    .replace(/\x1b\[[0-9;]*m/g, "")
    .slice(0, 200000);
}

function indentOf(line) {
  const match = /^[ ]*/.exec(line);
  return match ? match[0].length : 0;
}

function classifyHeader(line) {
  const text = line.trim();
  if (!text) return null;
  if (/^(usage|synopsis)\b/i.test(text) && text.length < 500) return "usage";
  if (text.length > 64) return null;
  if (/^name$/i.test(text)) return "name";
  if (/^description$/i.test(text)) return "description";
  if (/^(?:global\s+|local\s+)?(?:options|optional arguments|flags)\b/i.test(text)) {
    return "options";
  }
  if (/^positional arguments\b/i.test(text)) return "positional";
  if (
    /^(?:available\s+commands|commands|subcommands|available\s+subcommands|common\s+commands|the\s+following\s+commands)\b/i.test(
      text
    )
  ) {
    return "commands";
  }
  if (/^these are common\b.*\bcommands\b/i.test(text)) return "commands";
  if (/^[A-Z][A-Z0-9 ,/()-]*$/.test(text)) {
    if (/\bCOMMANDS\b/.test(text)) return "commands";
    if (/\b(OPTIONS|FLAGS)\b/.test(text)) return "options";
    if (text === "DESCRIPTION") return "description";
    if (text === "NAME") return "name";
  }
  return null;
}

function parseAlternative(part) {
  const text = part.trim();
  if (!text) return null;
  const match =
    /^(-[A-Za-z0-9?](?:\[[^\]]+\])?|--\[no-\][A-Za-z0-9][\w-]*|--[A-Za-z0-9][\w-]*)(?:(?:=|\s+)(\[[^\]]+\]|<[^>]+>|\{[^}]+\}|[A-Z][A-Z0-9_-]*))?$/.exec(
      text
    );
  if (!match) return null;
  let flag = match[1];
  let placeholder = match[2] || null;
  if (flag.startsWith("--[no-]")) flag = "--" + flag.slice("--[no-]".length);
  const attached = /^(-[A-Za-z0-9?])\[([^\]]+)\]$/.exec(flag);
  if (attached) {
    flag = attached[1];
    if (!placeholder) placeholder = `<${attached[2].replace(/^<|>$/g, "")}>`;
  }
  return { flag, placeholder };
}

function specParts(spec) {
  return spec
    .split(/\s*,\s*|\s+\|\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function specFullyParsed(spec) {
  const parts = specParts(spec);
  return parts.length > 0 && parts.every((part) => parseAlternative(part));
}

function parseSpec(spec) {
  const flags = [];
  let placeholder = null;
  for (const part of specParts(spec)) {
    const alt = parseAlternative(part);
    if (!alt) continue;
    flags.push(alt.flag);
    if (alt.placeholder) placeholder = alt.placeholder;
  }
  return { flags, placeholder };
}

function looksLikeProse(desc) {
  if (!desc) return false;
  const first = desc.split(/\s+/)[0];
  if (/^[A-Z][A-Z0-9_-]*$/.test(first)) return false;
  if (first.startsWith("<") || first.startsWith("-") || first.startsWith("[")) return false;
  return /^[A-Za-z"'(]/.test(desc);
}

function splitSpecAndDesc(line) {
  const trimmed = line.trim();
  const gap = /\s{2,}/g;
  let match;
  while ((match = gap.exec(trimmed))) {
    const spec = trimmed.slice(0, match.index).trim();
    const desc = trimmed.slice(match.index).trim();
    if (specFullyParsed(spec) && desc && !desc.startsWith("<")) return { spec, desc };
  }
  if (specFullyParsed(trimmed)) return { spec: trimmed, desc: "" };
  const tokens = trimmed.split(/\s+/);
  for (let i = 1; i < tokens.length; i += 1) {
    const spec = tokens.slice(0, i).join(" ");
    const desc = tokens.slice(i).join(" ");
    if (specFullyParsed(spec) && looksLikeProse(desc)) return { spec, desc };
  }
  return { spec: trimmed, desc: "" };
}

function isFlagLine(line) {
  const trimmed = line.trim();
  if (!/^(-\w|--[A-Za-z0-9\[])/.test(trimmed)) return false;
  if (/^-{3,}$/.test(trimmed)) return false;
  const { spec } = splitSpecAndDesc(trimmed);
  return specFullyParsed(spec);
}

function snake(value) {
  return String(value || "")
    .replace(/[^\w]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
}

const MAX_NAME = 64;

function safeName(name, limit = MAX_NAME) {
  let text = snake(name);
  if (!text) text = "flag";
  if (!/^[a-z_]/.test(text)) text = "opt_" + text;
  const cap = Math.max(1, Math.min(limit, MAX_NAME));
  return text.slice(0, cap);
}

function paramName(longFlag, shortFlag, placeholder) {
  if (longFlag) {
    const name = snake(longFlag.replace(/^--/, ""));
    if (name) return name;
  }
  const fromPlaceholder = placeholder
    ? snake(String(placeholder).replace(/\.\.\.$/, "").replace(/^[<\[{]|[>\]}]$/g, ""))
    : "";
  if (!longFlag && fromPlaceholder.length > 1) return fromPlaceholder;
  if (shortFlag) {
    const name = snake(shortFlag.replace(/^-/, ""));
    if (name) return name;
  }
  return fromPlaceholder || "flag";
}

function extractEnum(placeholder, description) {
  const text = `${placeholder || ""} ${description || ""}`;
  const curly = /\{([^{}]+\|[^{}]+)\}/.exec(text);
  if (curly) {
    const parts = curly[1]
      .split("|")
      .map((part) => part.trim())
      .filter((part) => /^[A-Za-z0-9_-]+$/.test(part));
    if (parts.length >= 2) return parts;
  }
  const pipes = /\(([A-Za-z0-9_-]+(?:\|[A-Za-z0-9_-]+)+)\)/.exec(text);
  if (pipes) return pipes[1].split("|").map((part) => part.trim());
  const oneOf = /\bone of:?\s+([^.]+)/i.exec(description || "");
  if (oneOf) {
    const parts = oneOf[1]
      .split(/,|\bor\b/i)
      .map((part) => part.trim().replace(/[.\s]+$/g, ""))
      .filter((part) => /^[A-Za-z0-9_-]+$/.test(part));
    if (parts.length >= 2) return parts;
  }
  const parenList = /\(([A-Za-z0-9_-]+(?:,\s*[A-Za-z0-9_-]+){1,})\)/.exec(description || "");
  if (parenList) {
    const parts = parenList[1]
      .split(",")
      .map((part) => part.trim())
      .filter((part) => /^[A-Za-z0-9_-]+$/.test(part));
    if (parts.length >= 2) return parts;
  }
  return null;
}

function isRepeatable(description, placeholder) {
  if (placeholder && /\.\.\./.test(placeholder)) return true;
  return /\b(repeatable|repeatedly|multiple times|more than once|can be (?:used|specified|given|passed) (?:multiple|more)|one or more)\b/i.test(
    description || ""
  );
}

function isRequiredText(description) {
  if (!description) return false;
  if (/\b(optional|unless|not required|if any)\b/i.test(description)) return false;
  return /\brequired\b/i.test(description);
}

function inferScalarType(placeholder, description, name) {
  const blob = `${placeholder || ""} ${name} ${description || ""}`.toLowerCase();
  if (/<(?:num|count|port|int|n|seconds|retries|retry)>/i.test(placeholder || "")) return "integer";
  if (
    /\b(integer|count|port|retries|seconds|timeout)\b/.test(blob) &&
    !/\b(timestamp|date|time of)\b/.test(blob)
  ) {
    return "integer";
  }
  if (/\b(float|double|ratio|percent)\b/.test(blob)) return "number";
  return "string";
}

function refreshFlag(flag) {
  const wrapped = flag.placeholder ? `<${flag.placeholder}>` : "";
  const enumVals = extractEnum(wrapped, flag.description);
  if (enumVals) {
    flag.enum = enumVals;
    flag.type = "string";
  }
  if (flag.type !== "boolean" && isRepeatable(flag.description, flag.placeholder)) flag.array = true;
  if (isRequiredText(flag.description) && flag.type !== "boolean") flag.required = true;
}

function buildFlag(line) {
  const { spec, desc } = splitSpecAndDesc(line.trim());
  if (!specFullyParsed(spec)) return null;
  const { flags, placeholder } = parseSpec(spec);
  if (!flags.length) return null;
  const longFlag = flags.find((flag) => flag.startsWith("--")) || null;
  const shortFlag = flags.find((flag) => /^-[^-]/.test(flag)) || null;
  const enumVals = extractEnum(placeholder, desc);
  const name = safeName(paramName(longFlag, shortFlag, placeholder));
  let type = "boolean";
  if (placeholder || enumVals) type = enumVals ? "string" : inferScalarType(placeholder, desc, name);
  const flag = {
    name,
    type,
    array: type !== "boolean" && isRepeatable(desc, placeholder),
    enum: enumVals,
    required: isRequiredText(desc) && type !== "boolean",
    description: tidy(desc),
    long: longFlag,
    short: shortFlag,
    kind: "flag",
    placeholder: placeholder
      ? String(placeholder)
          .replace(/^<|>$/g, "")
          .replace(/\.\.\.$/, "")
      : "",
    indent: indentOf(line),
  };
  return flag;
}

function sameFlag(a, b) {
  if (a.long && b.long && a.long === b.long) return true;
  if (a.short && b.short && a.short === b.short) {
    if (a.long && b.long && a.long !== b.long) return false;
    return true;
  }
  return false;
}

function parseSubcommand(line) {
  const match = /^\s*([a-z][a-z0-9-]*)\s{2,}(\S.*)$/i.exec(line);
  if (!match || match[1].length > 30) return null;
  if (/^(usage|options|option|commands|command|description|or|flags|name)$/i.test(match[1])) {
    return null;
  }
  return { name: match[1].toLowerCase(), description: tidy(match[2]) };
}

function parsePositionalLine(line) {
  const match = /^\s*([a-z][a-z0-9_-]*)\s{2,}(\S.*)$/i.exec(line);
  if (!match || match[1].length > 40) return null;
  return { name: safeName(match[1]), description: tidy(match[2]) };
}

function isProseLine(line) {
  const text = line.trim();
  if (text.length < 12 || text.length > 320) return false;
  if (classifyHeader(line) || isFlagLine(line)) return false;
  if (/^[-<[]/.test(text)) return false;
  return /^[A-Z]/.test(text);
}

function scanUsage(usage) {
  const tokens = [];
  const source = usage.trim();
  let i = 0;
  while (i < source.length) {
    if (/\s/.test(source[i]) || source[i] === "]") {
      i += 1;
      continue;
    }
    if (source[i] === "[") {
      let depth = 1;
      let j = i + 1;
      while (j < source.length && depth > 0) {
        if (source[j] === "[") depth += 1;
        else if (source[j] === "]") depth -= 1;
        j += 1;
      }
      tokens.push({ raw: source.slice(i, j), optional: true });
      i = j;
      continue;
    }
    let j = i;
    while (j < source.length && !/\s/.test(source[j]) && source[j] !== "[" && source[j] !== "]") {
      j += 1;
    }
    if (j === i) {
      i += 1;
      continue;
    }
    tokens.push({ raw: source.slice(i, j), optional: false });
    i = j;
  }
  return tokens;
}

function placeholdersOf(text) {
  const found = [];
  const re = /<([^<>]+)>/g;
  let match;
  while ((match = re.exec(text))) found.push(match[1]);
  return found;
}

function isOptionGroup(raw) {
  const inner = raw.replace(/^\[/, "").replace(/\]$/, "").trim();
  if (!inner || inner === "--") return true;
  if (/^(?:options?|flags?)(?:\.\.\.)?$/i.test(inner)) return true;
  if (/(^|\s)-{1,2}[A-Za-z0-9?]/.test(inner) || inner.startsWith("--")) return true;
  return false;
}

function isFlagToken(raw) {
  return /^--?[A-Za-z0-9?]/.test(raw);
}

function attachedFlagValue(raw) {
  const match = /^(--?[A-Za-z0-9?][\w-]*)=(.+)$/.exec(raw);
  if (!match) return null;
  return { flag: match[1], placeholder: match[2] };
}

function isValueToken(raw) {
  return /^<[^<>]+>$/.test(raw) || /^[A-Z][A-Z0-9_-]*$/.test(raw);
}

function braceSubcommands(raw) {
  const match = /^\{([a-z0-9_-]+(?:\|[a-z0-9_-]+)+)\}$/i.exec(String(raw || "").trim());
  if (!match) return null;
  const parts = match[1].split("|");
  if (!parts.every((part) => /^[a-z][a-z0-9_-]*$/.test(part))) return null;
  return parts;
}

function analyzeUsage(usage) {
  const tokens = scanUsage(usage);
  const commandParts = [];
  const positionals = [];
  const requiredFlags = [];
  const braceSubs = [];
  let subcommandRequired = null;
  let commandDone = false;

  function noteBraces(parts, required) {
    if (subcommandRequired === null) subcommandRequired = required;
    else if (required) subcommandRequired = true;
    for (const name of parts) {
      if (!braceSubs.some((item) => item.name === name)) braceSubs.push({ name, description: "" });
    }
  }

  function addPositional(name, required, array) {
    positionals.push({
      name: safeName(String(name).replace(/\.\.\.$/, "").replace(/\.[a-z0-9]+$/i, "")),
      required,
      array,
      description: "",
    });
  }

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    const isWord =
      !token.optional &&
      !isFlagToken(token.raw) &&
      !token.raw.startsWith("<") &&
      !token.raw.startsWith("{");
    if (!commandDone && isWord) {
      commandParts.push(token.raw.replace(/[,:;]+$/g, ""));
      continue;
    }
    commandDone = true;

    if (!token.optional && isFlagToken(token.raw)) {
      const attached = attachedFlagValue(token.raw);
      let placeholder = attached ? attached.placeholder : null;
      const flag = attached ? attached.flag : token.raw;
      if (!placeholder) {
        const next = tokens[i + 1];
        if (next && !next.optional && isValueToken(next.raw)) {
          placeholder = next.raw;
          i += 1;
        }
      }
      requiredFlags.push({ flag, placeholder });
      continue;
    }

    const ownBraces = braceSubcommands(token.raw);
    if (ownBraces) {
      noteBraces(ownBraces, !token.optional);
      continue;
    }

    if (token.optional) {
      if (isOptionGroup(token.raw)) continue;
      const inner = token.raw.slice(1, -1).trim();
      const grouped = braceSubcommands(inner);
      if (grouped) {
        noteBraces(grouped, false);
        continue;
      }
      const holders = placeholdersOf(inner);
      if (holders.length) {
        for (const holder of holders) addPositional(holder, false, /\.\.\./.test(holder) || /\.\.\./.test(inner));
      } else if (/^[A-Za-z][\w.-]*$/.test(inner)) {
        addPositional(inner, false, false);
      }
      continue;
    }

    const holders = placeholdersOf(token.raw);
    if (holders.length) {
      for (const holder of holders) addPositional(holder, true, /\.\.\./.test(token.raw));
      continue;
    }
    if (/^[A-Za-z][\w.-]*$/.test(token.raw) && !/^options?$/i.test(token.raw)) {
      addPositional(token.raw, true, false);
    }
  }

  return {
    command: commandParts.join(" ").trim(),
    positionals,
    requiredFlags,
    braceSubcommands: braceSubs,
    subcommandRequired,
  };
}

function flagsFromUsage(usage) {
  const found = [];
  const re =
    /(?:^|[\s\[|(])(-[A-Za-z0-9?]|--[A-Za-z0-9][\w-]*)(?:=(<[^>\s]+>|[A-Za-z][A-Za-z0-9_-]*)|(?:\s+)(<[^>\s]+>|[A-Z][A-Z0-9_-]*))?/g;
  let match;
  while ((match = re.exec(usage))) {
    found.push({ flag: match[1], placeholder: match[2] || match[3] || null });
  }
  return found;
}

function subcommandsFromUsage(usage) {
  const found = [];
  const re = /\{([a-z0-9_-]+(?:\|[a-z0-9_-]+)+)\}/gi;
  let match;
  while ((match = re.exec(usage))) {
    const before = usage.slice(Math.max(0, match.index - 2), match.index);
    if (/[=-]/.test(before)) continue;
    const parts = match[1].split("|");
    if (!parts.every((part) => /^[a-z][a-z0-9_-]*$/.test(part))) continue;
    for (const part of parts) found.push({ name: part, description: "" });
  }
  return found;
}

function toFunctionName(command, nameHint) {
  const source = (command || nameHint || "tool").trim().toLowerCase();
  let name = source
    .replace(/\.([a-z0-9]+)$/i, "_$1")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/_+/g, "_");
  if (!name || !/^[a-z]/.test(name)) name = "tool";
  return name.slice(0, 64);
}

function uniqueName(name, used) {
  const base = safeName(name);
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  let i = 2;
  while (i < 1000) {
    const suffix = i === 2 ? "_option" : `_option_${i}`;
    const stem = safeName(base, MAX_NAME - suffix.length);
    const alt = `${stem}${suffix}`;
    if (!used.has(alt)) {
      used.add(alt);
      return alt;
    }
    i += 1;
  }
  const fallback = safeName(`p_${used.size}`);
  used.add(fallback);
  return fallback;
}

function canContinue(mode) {
  return mode === "scan" || mode === "options";
}

function parseHelp(raw) {
  const lines = cleanHelp(raw).split("\n");
  let mode = "scan";
  let usageIndent = null;
  const usageParts = [];
  let nameHint = "";
  let nameDescription = "";
  let bodyDescription = "";
  let proseDescription = "";
  const flags = [];
  const subcommands = [];
  const positionalNotes = [];
  let current = null;

  function addFlag(flag) {
    if (!flag) return current;
    const dup = flags.find((item) => sameFlag(item, flag));
    if (dup) {
      if (!dup.description && flag.description) dup.description = flag.description;
      if (!dup.placeholder && flag.placeholder) dup.placeholder = flag.placeholder;
      if (!dup.long && flag.long) dup.long = flag.long;
      if (!dup.short && flag.short) dup.short = flag.short;
      if (!dup.enum && flag.enum) dup.enum = flag.enum;
      refreshFlag(dup);
      return dup;
    }
    flags.push(flag);
    return flag;
  }

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const header = classifyHeader(line);

    if (mode === "usage" && !header) {
      if (!line.trim() || /^\s*or:/i.test(line)) {
        mode = "scan";
        continue;
      }
      const indent = indentOf(line);
      if (usageIndent === null) {
        usageIndent = indent;
        usageParts.push(line.trim());
        continue;
      }
      if (indent > usageIndent) {
        usageParts.push(line.trim());
        continue;
      }
      mode = "scan";
      i -= 1;
      continue;
    }

    if (header) {
      current = null;
      if (header === "usage") {
        mode = "usage";
        const rest = line.replace(/^\s*(?:usage|synopsis)\s*:?\s*/i, "").trim();
        if (rest) {
          usageParts.push(rest);
          usageIndent = indentOf(line);
        } else {
          usageIndent = null;
        }
      } else {
        mode = header;
      }
      continue;
    }

    if (mode === "name") {
      if (!line.trim()) {
        mode = "scan";
        continue;
      }
      const match = /^(\S+)\s+[-–—]\s+(.+)$/.exec(line.trim());
      if (match) {
        nameHint = match[1];
        nameDescription = tidy(match[2]);
      }
      mode = "scan";
      continue;
    }

    if (mode === "description") {
      if (!line.trim()) {
        if (bodyDescription) mode = "scan";
        continue;
      }
      bodyDescription = tidy(`${bodyDescription} ${line.trim()}`);
      continue;
    }

    if (!line.trim()) {
      current = null;
      continue;
    }

    if (current && canContinue(mode) && indentOf(line) > current.indent) {
      current.description = tidy(`${current.description} ${line.trim()}`);
      refreshFlag(current);
      continue;
    }

    if (isFlagLine(line)) {
      current = addFlag(buildFlag(line));
      if (mode === "commands" || mode === "positional") mode = "options";
      continue;
    }

    if (current && canContinue(mode)) {
      current.description = tidy(`${current.description} ${line.trim()}`);
      refreshFlag(current);
      continue;
    }

    if (mode === "commands") {
      const sub = parseSubcommand(line);
      if (sub) subcommands.push(sub);
      continue;
    }

    if (mode === "positional") {
      const positional = parsePositionalLine(line);
      if (positional) positionalNotes.push(positional);
      continue;
    }

    if (!proseDescription && mode === "scan" && isProseLine(line)) {
      proseDescription = tidy(line);
    }
  }

  const usage = usageParts.join(" ").replace(/\s+/g, " ").trim();
  const usageInfo = usage
    ? analyzeUsage(usage)
    : { command: "", positionals: [], requiredFlags: [], braceSubcommands: [], subcommandRequired: null };

  for (const item of flagsFromUsage(usage)) {
    const longFlag = item.flag.startsWith("--") ? item.flag : null;
    const shortFlag = longFlag ? null : item.flag;
    if (flags.some((flag) => (longFlag && flag.long === longFlag) || (shortFlag && flag.short === shortFlag))) {
      continue;
    }
    const placeholder = item.placeholder
      ? item.placeholder.startsWith("<")
        ? ` ${item.placeholder}`
        : `=${item.placeholder}`
      : "";
    const synthetic = buildFlag(`${item.flag}${placeholder}`);
    if (!synthetic) continue;
    synthetic.indent = 0;
    if (!synthetic.description) synthetic.description = `Pass ${item.flag}.`;
    addFlag(synthetic);
  }

  for (const item of usageInfo.requiredFlags || []) {
    const longFlag = item.flag.startsWith("--") ? item.flag : null;
    const shortFlag = longFlag ? null : item.flag;
    const existing = flags.find(
      (flag) => (longFlag && flag.long === longFlag) || (shortFlag && flag.short === shortFlag)
    );
    if (!existing) continue;
    const takesValue = Boolean(item.placeholder) || existing.type !== "boolean" || Boolean(existing.placeholder);
    if (!takesValue) continue;
    existing.required = true;
    if (item.placeholder && !existing.placeholder) {
      existing.placeholder = String(item.placeholder).replace(/^<|>$/g, "");
      if (!existing.enum) {
        existing.type = inferScalarType(item.placeholder, existing.description, existing.name);
      }
    }
  }

  for (const sub of usageInfo.braceSubcommands || []) {
    if (!subcommands.some((item) => item.name === sub.name)) subcommands.push(sub);
  }

  if (!subcommands.length) {
    for (const sub of subcommandsFromUsage(usage)) {
      if (!subcommands.some((item) => item.name === sub.name)) subcommands.push(sub);
    }
  }

  const seenSub = new Set();
  const uniqueSubs = [];
  for (const sub of subcommands) {
    if (seenSub.has(sub.name)) continue;
    seenSub.add(sub.name);
    uniqueSubs.push(sub);
    if (uniqueSubs.length === 40) break;
  }

  const notes = new Map(positionalNotes.map((item) => [item.name, item.description]));
  const used = new Set();
  if (uniqueSubs.length) used.add("subcommand");
  const flagParams = [];
  const positionalParams = [];
  const positionalDrafts = [];

  for (const positional of usageInfo.positionals) {
    if (GENERIC_POSITIONALS.has(positional.name)) continue;
    if (uniqueSubs.length && (positional.name === "command" || positional.name === "subcommand")) continue;
    const note = notes.get(positional.name) || "";
    positionalDrafts.push({
      name: positional.name,
      type: "string",
      array: positional.array,
      enum: null,
      required: positional.required && !/\boptional\b/i.test(note),
      description: note,
      long: null,
      short: null,
      kind: "positional",
      placeholder: positional.name,
    });
  }

  for (const note of positionalNotes) {
    if (GENERIC_POSITIONALS.has(note.name)) continue;
    if (positionalDrafts.some((item) => item.placeholder === note.name || item.name === note.name)) continue;
    positionalDrafts.push({
      name: note.name,
      type: "string",
      array: false,
      enum: null,
      required: !/\boptional\b/i.test(note.description),
      description: note.description,
      long: null,
      short: null,
      kind: "positional",
      placeholder: note.name,
    });
  }

  for (const positional of positionalDrafts) {
    positionalParams.push({ ...positional, name: uniqueName(positional.name, used) });
  }

  for (const flag of flags) {
    flagParams.push({ ...flag, name: uniqueName(flag.name, used) });
  }

  const parameters = [];
  if (uniqueSubs.length) {
    const commandRequired =
      usageInfo.subcommandRequired === null || usageInfo.subcommandRequired === undefined
        ? usageInfo.positionals.some(
            (item) => item.required && (item.name === "command" || item.name === "subcommand")
          )
        : usageInfo.subcommandRequired;
    const summary = uniqueSubs
      .map((sub) => (sub.description ? `${sub.name}: ${sub.description}` : sub.name))
      .join("; ");
    parameters.push({
      name: "subcommand",
      type: "string",
      array: false,
      enum: uniqueSubs.map((sub) => sub.name),
      required: commandRequired,
      description: tidy(summary).slice(0, 500),
      long: null,
      short: null,
      kind: "subcommand",
      placeholder: "subcommand",
    });
  }
  const requiredPositionals = positionalParams.filter((param) => param.required);
  const optionalPositionals = positionalParams.filter((param) => !param.required);
  parameters.push(...requiredPositionals, ...flagParams, ...optionalPositionals);

  const command = usageInfo.command || String(nameHint || "").replace(/-/g, " ").trim();
  let description = bodyDescription || nameDescription || proseDescription;
  if (!description) {
    description = command ? `Run ${command}.` : "Paste CLI --help output to build a tool schema.";
  }

  return {
    command,
    name: toFunctionName(command, nameHint),
    description: description.slice(0, 600),
    parameters,
    subcommands: uniqueSubs,
    doubleDash: /(?:\[--\]|(?:^|\s)--(?:\s|$))/.test(usage),
    usage,
  };
}

function describeParam(param) {
  const bits = [];
  if (param.description) bits.push(tidy(param.description));
  if (param.kind === "flag") {
    const label = [param.short, param.long].filter(Boolean).join(", ");
    if (label) bits.push(`CLI: ${label}.`);
  } else if (param.kind === "positional") {
    bits.push("Positional argument.");
  } else if (param.kind === "subcommand") {
    bits.push("Subcommand to run.");
  }
  const text = tidy(bits.join(" ")) || param.name;
  return text.length > 500 ? `${text.slice(0, 497)}...` : text;
}

function toSchema(model) {
  const properties = {};
  const required = [];
  for (const param of model.parameters) {
    const prop = {};
    const scalar = param.enum ? "string" : param.type === "boolean" ? "boolean" : param.type;
    if (param.array) {
      prop.type = "array";
      prop.items = { type: scalar === "boolean" ? "string" : scalar };
      if (param.enum) prop.items.enum = param.enum;
    } else {
      prop.type = scalar;
      if (param.enum) prop.enum = param.enum;
    }
    prop.description = describeParam(param);
    properties[param.name] = prop;
    if (param.required) required.push(param.name);
  }
  return {
    type: "function",
    function: {
      name: model.name || "tool",
      description: model.description,
      parameters: {
        type: "object",
        properties,
        required,
      },
    },
  };
}

function tokenFor(param) {
  let token;
  if (param.kind === "subcommand") token = "<subcommand>";
  else if (param.kind === "positional") token = `<${param.name}>${param.array ? "..." : ""}`;
  else if (param.type === "boolean" && !param.array) token = param.long || param.short || `--${param.name}`;
  else token = `${param.long || param.short || `--${param.name}`} <${param.name}>`;
  return param.required ? token : `[${token}]`;
}

function toTemplate(model) {
  const parts = [model.command || model.name || "command"];
  const flags = model.parameters.filter((param) => param.kind === "flag");
  const subs = model.parameters.filter((param) => param.kind === "subcommand");
  const positionals = model.parameters.filter((param) => param.kind === "positional");
  for (const param of subs) parts.push(tokenFor(param));
  for (const param of flags) parts.push(tokenFor(param));
  if (model.doubleDash && positionals.length) parts.push("[--]");
  for (const param of positionals) parts.push(tokenFor(param));
  return parts.join(" ");
}

function shellQuote(value) {
  const text = String(value);
  if (text === "") return "''";
  if (text.startsWith("-")) return `'${text.replace(/'/g, `'\\''`)}'`;
  if (/^[A-Za-z0-9_./:=@+,]+$/.test(text)) return text;
  return `'${text.replace(/'/g, `'\\''`)}'`;
}

function listValues(param, raw) {
  if (raw == null || raw === false) return [];
  if (param.type === "boolean" && !param.array) return raw === true || raw === "true" ? ["true"] : [];
  const text = String(raw);
  if (param.array) return text.split(/\n/).filter((item) => item !== "");
  return text === "" ? [] : [text];
}

function toCommand(model, values) {
  const parts = [model.command || model.name || "command"];
  const groups = ["subcommand", "flag"];
  for (const kind of groups) {
    for (const param of model.parameters) {
      if (param.kind !== kind) continue;
      if (kind === "subcommand") {
        const items = listValues(param, values[param.name]);
        if (items.length) parts.push(shellQuote(items[0]));
        continue;
      }
      const flag = param.long || param.short;
      if (!flag) continue;
      if (param.type === "boolean" && !param.array) {
        if (values[param.name] === true || values[param.name] === "true") parts.push(flag);
        continue;
      }
      const items = listValues(param, values[param.name]);
      if (param.array) {
        for (const item of items) parts.push(flag, shellQuote(item));
      } else if (items.length) parts.push(flag, shellQuote(items[0]));
    }
  }
  const positionalValues = [];
  for (const param of model.parameters) {
    if (param.kind !== "positional") continue;
    for (const item of listValues(param, values[param.name])) positionalValues.push(shellQuote(item));
  }
  if (positionalValues.length && model.doubleDash) parts.push("--");
  parts.push(...positionalValues);
  return parts.join(" ");
}

function renderJson(pre, value) {
  const json = JSON.stringify(value, null, 2);
  pre.replaceChildren();
  const re = /"(?:\\.|[^"\\])*"|-?\b\d+(?:\.\d+)?\b|\b(?:true|false|null)\b|[{}\[\],:]/g;
  let last = 0;
  let match;
  while ((match = re.exec(json))) {
    if (match.index > last) pre.appendChild(document.createTextNode(json.slice(last, match.index)));
    const token = match[0];
    const span = document.createElement("span");
    if (token.startsWith('"')) {
      span.className = /^\s*:/.test(json.slice(match.index + token.length)) ? "j-key" : "j-str";
    } else if (token === "true" || token === "false" || token === "null") span.className = "j-bool";
    else if (/^-?\d/.test(token)) span.className = "j-num";
    else span.className = "j-punct";
    span.textContent = token;
    pre.appendChild(span);
    last = match.index + token.length;
  }
  if (last < json.length) pre.appendChild(document.createTextNode(json.slice(last)));
  return json;
}

function summarize(model) {
  const flags = model.parameters.filter((param) => param.kind === "flag").length;
  const positionals = model.parameters.filter((param) => param.kind === "positional").length;
  const subs = model.subcommands.length;
  const required = model.parameters.filter((param) => param.required).map((param) => param.name);
  const bits = [
    model.name,
    `${flags} flag${flags === 1 ? "" : "s"}`,
    `${positionals} positional${positionals === 1 ? "" : "s"}`,
    `${subs} subcommand${subs === 1 ? "" : "s"}`,
  ];
  if (required.length) bits.push(`required: ${required.join(", ")}`);
  return bits.join(" · ");
}

function fieldControl(param, previous) {
  if (param.type === "boolean" && !param.array) {
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = previous === true;
    return input;
  }
  if (param.enum && !param.array) {
    const select = document.createElement("select");
    const empty = document.createElement("option");
    empty.value = "";
    empty.textContent = "Choose…";
    select.appendChild(empty);
    for (const value of param.enum) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value;
      select.appendChild(option);
    }
    if (typeof previous === "string") select.value = previous;
    return select;
  }
  if (param.array) {
    const area = document.createElement("textarea");
    area.rows = 3;
    area.spellcheck = false;
    area.placeholder = "One value per line";
    area.value = typeof previous === "string" ? previous : "";
    return area;
  }
  const input = document.createElement("input");
  input.type = param.type === "integer" || param.type === "number" ? "number" : "text";
  if (param.type === "integer") input.step = "1";
  if (param.type === "number") input.step = "any";
  input.autocomplete = "off";
  input.spellcheck = false;
  input.placeholder = param.placeholder ? `<${param.placeholder}>` : "";
  input.value = typeof previous === "string" ? previous : "";
  return input;
}

function boot() {
  const help = document.getElementById("help");
  const hint = document.getElementById("parse-hint");
  const schemaOut = document.getElementById("schema-out");
  const templateOut = document.getElementById("command-template");
  const filledOut = document.getElementById("command-filled");
  const form = document.getElementById("param-form");
  const fnName = document.getElementById("fn-name");
  const tabSchema = document.getElementById("tab-schema");
  const tabCommand = document.getElementById("tab-command");
  const viewSchema = document.getElementById("view-schema");
  const viewCommand = document.getElementById("view-command");
  const copySchema = document.getElementById("copy-schema");
  const copyCommand = document.getElementById("copy-command");
  if (!help || !schemaOut || !form) return;

  let currentModel = null;
  let latestJson = "";

  function readValues() {
    const values = {};
    if (!currentModel) return values;
    for (const param of currentModel.parameters) {
      const el = document.getElementById(`f-${param.name}`);
      if (!el) continue;
      values[param.name] = el.type === "checkbox" ? el.checked : el.value;
    }
    return values;
  }

  function renderForm(model, previous) {
    form.replaceChildren();
    if (!model.parameters.length) {
      const empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = "No parameters yet. Paste --help output above.";
      form.appendChild(empty);
      return;
    }
    for (const param of model.parameters) {
      const wrap = document.createElement("label");
      wrap.className = "field";
      const head = document.createElement("span");
      head.className = "field-name";
      const name = document.createElement("span");
      name.textContent = param.name;
      head.appendChild(name);
      if (param.required) {
        const star = document.createElement("span");
        star.className = "req";
        star.textContent = "*";
        star.title = "Required";
        head.appendChild(star);
      }
      const kind = document.createElement("span");
      kind.className = "kind";
      kind.textContent =
        param.kind === "flag" ? [param.short, param.long].filter(Boolean).join(", ") : param.kind;
      head.appendChild(kind);
      const control = fieldControl(param, previous[param.name]);
      control.id = `f-${param.name}`;
      if (param.type === "boolean" && !param.array) {
        const row = document.createElement("span");
        row.className = "check-row";
        row.append(control, head);
        wrap.appendChild(row);
      } else {
        wrap.append(head, control);
      }
      if (param.description) {
        const small = document.createElement("small");
        small.textContent = param.description;
        small.title = param.description;
        wrap.appendChild(small);
      }
      form.appendChild(wrap);
    }
  }

  function updateFilled() {
    if (!currentModel || !help.value.trim()) {
      filledOut.textContent = "";
      return;
    }
    filledOut.textContent = toCommand(currentModel, readValues());
  }

  function safeParse(text) {
    try {
      return parseHelp(text);
    } catch (err) {
      return {
        command: "",
        name: "tool",
        description: "Could not parse that help text. Try a shorter excerpt.",
        parameters: [],
        subcommands: [],
        doubleDash: false,
        usage: "",
      };
    }
  }

  function refresh(options) {
    const previous = readValues();
    currentModel = safeParse(help.value);
    latestJson = renderJson(schemaOut, toSchema(currentModel));
    hint.textContent = help.value.trim() ? summarize(currentModel) : "Paste --help output, or load an example.";
    fnName.textContent = currentModel.command || currentModel.name;
    templateOut.textContent = help.value.trim() ? toTemplate(currentModel) : "command [flags]";
    renderForm(currentModel, previous);
    updateFilled();
    if (options && options.resetScroll) {
      schemaOut.scrollTop = 0;
      form.scrollTop = 0;
    }
  }

  function setPressed(which) {
    document.getElementById("ex-git").setAttribute("aria-pressed", which === "git" ? "true" : "false");
    document.getElementById("ex-curl").setAttribute("aria-pressed", which === "curl" ? "true" : "false");
  }

  function setExample(which) {
    help.value = which === "curl" ? CURL_HELP : GIT_COMMIT_HELP;
    setPressed(which);
    refresh({ resetScroll: true });
  }

  function showTab(name) {
    const schema = name === "schema";
    viewSchema.hidden = !schema;
    viewCommand.hidden = schema;
    tabSchema.setAttribute("aria-selected", schema ? "true" : "false");
    tabCommand.setAttribute("aria-selected", schema ? "false" : "true");
    copySchema.hidden = !schema;
    copyCommand.hidden = schema;
  }

  function copyWithSelection(text) {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "0";
    area.style.left = "0";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.focus();
    area.select();
    area.setSelectionRange(0, area.value.length);
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (err) {
      ok = false;
    }
    area.remove();
    return ok;
  }

  async function copyText(text, button) {
    const original = button.textContent;
    let ok = false;
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        ok = true;
      } catch (err) {
        ok = false;
      }
    }
    if (!ok) ok = copyWithSelection(text);
    button.textContent = ok ? "Copied" : "Copy failed";
    window.setTimeout(() => {
      button.textContent = original;
    }, 1400);
  }

  help.addEventListener("input", () => {
    setPressed(null);
    refresh();
  });
  document.getElementById("ex-git").addEventListener("click", () => setExample("git"));
  document.getElementById("ex-curl").addEventListener("click", () => setExample("curl"));
  document.getElementById("btn-clear").addEventListener("click", () => {
    help.value = "";
    setPressed(null);
    refresh({ resetScroll: true });
    help.focus();
  });
  tabSchema.addEventListener("click", () => showTab("schema"));
  tabCommand.addEventListener("click", () => showTab("command"));
  for (const tab of [tabSchema, tabCommand]) {
    tab.addEventListener("keydown", (event) => {
      const order = [tabSchema, tabCommand];
      const index = order.indexOf(event.currentTarget);
      let next = -1;
      if (event.key === "ArrowRight") next = (index + 1) % order.length;
      else if (event.key === "ArrowLeft") next = (index - 1 + order.length) % order.length;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = order.length - 1;
      if (next < 0 || next === index) return;
      event.preventDefault();
      showTab(next === 0 ? "schema" : "command");
      order[next].focus();
    });
  }
  form.addEventListener("submit", (event) => event.preventDefault());
  form.addEventListener("input", updateFilled);
  form.addEventListener("change", updateFilled);
  copySchema.addEventListener("click", () => copyText(latestJson, copySchema));
  copyCommand.addEventListener("click", () =>
    copyText(filledOut.textContent || templateOut.textContent, copyCommand)
  );

  const initial = new URLSearchParams(window.location.search).get("example");
  setExample(initial === "curl" ? "curl" : "git");
}

if (typeof window === "undefined") {
  globalThis.__cliHelpDemo = {
    parseHelp,
    toSchema,
    toTemplate,
    toCommand,
    GIT_COMMIT_HELP,
    CURL_HELP,
  };
}

if (typeof document !== "undefined") boot();
