(function () {
  const STATIONS = [
    {
      id: "find",
      name: "Find",
      copy: "Work appears, and the agent can see what the team sees.",
      rows: ["upkeep", "tools"],
    },
    {
      id: "build",
      name: "Build",
      copy: "The repo tells the agent what to make, and what must stop.",
      rows: ["principles", "instructions", "safety", "fresh-copy"],
    },
    {
      id: "check",
      name: "Check",
      copy: "The agent tests its own work, then a second agent reviews it.",
      rows: ["self-check", "second-review"],
    },
    {
      id: "ship",
      name: "Ship",
      copy: "The agent stays with the change. People decide the merge.",
      rows: ["merge"],
    },
  ];

  const ROWS = {
    upkeep: "scheduled agent looks for work",
    tools: "agent can see errors, data, discussion",
    principles: "product, design and security principles in the repo",
    instructions: "one AGENTS.md with real commands",
    safety: "safe actions run, risky ones stop",
    "fresh-copy": "fresh copy installs and passes",
    "self-check": "agent can test its own work end to end",
    "second-review": "a second agent reviews every change",
    merge: "agent follows a change to the end, people decide the merge",
  };

  const PROJECTS = {
    harbor: {
      name: "Harbor Notes",
      label: "Synthetic example · mostly ready",
      blurb:
        "A notes CLI with principles, a real AGENTS.md, and tests. The upkeep schedule lives in the owner’s account, so that row is asked. Second review is still missing.",
      rows: {
        upkeep: {
          verdict: "asked",
          evidence: "outside the repo",
          reason:
            "Asked: the weekly flaky-test job is a schedule in the owner’s account. The repo cannot show it.",
          excerpt:
            "No scheduled CI job starts an agent.\nAsked because the answer lives outside the repo:\n  Weekly flaky-test task, owner’s scheduled tasks, 2026-12-24.",
        },
        tools: {
          verdict: "pass",
          evidence: ".mcp.json",
          reason: "A shared error tool is connected. The key is a variable, not a written secret.",
          excerpt:
            '{\n  "mcpServers": {\n    "errors": {\n      "type": "http",\n      "url": "https://errors.example.com/mcp",\n      "headers": { "Authorization": "Bearer ${ERRORS_TOKEN}" }\n    }\n  }\n}',
        },
        principles: {
          verdict: "pass",
          evidence: "docs/principles.md",
          reason: "Product, design, and security each have a heading with text under it.",
          excerpt:
            "## Product\nFor people who keep notes at a terminal. It never syncs by itself.\n\n## Design\nOne command per action, plain text out, one note per line.\n\n## Security\nNotes stay on this machine. Never send them anywhere.",
        },
        instructions: {
          verdict: "pass",
          evidence: "AGENTS.md",
          reason: "One AGENTS.md names real commands from package.json.",
          excerpt:
            "## Commands\n- `npm test`: runs all the tests\n- `npm start`: opens the notes CLI\n\nCLAUDE.md holds `@AGENTS.md`, so every agent reads the same file.",
        },
        safety: {
          verdict: "pass",
          evidence: "AGENTS.md",
          reason: "Safe commands run. Risky actions are listed under Ask first.",
          excerpt:
            "## Ask first\n- Changing the notes file format\n- Pushing, merging, or publishing\n- Deleting a notebook",
        },
        "fresh-copy": {
          verdict: "pass",
          evidence: "package-lock.json · .github/workflows/test.yml",
          reason: "Git remote, lockfile, and CI that runs tests from a clean checkout.",
          excerpt:
            "on: [push, pull_request]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v6\n      - run: npm ci\n      - run: npm test",
        },
        "self-check": {
          verdict: "pass",
          evidence: "AGENTS.md · test/notes.test.js",
          reason: "Tests exist, and Check your work tells the agent how to run them.",
          excerpt:
            "## Check your work\n`npm test` runs the CLI with a temporary notes file.\nWorking means every test passes. Never skip or loosen a test.",
        },
        "second-review": {
          verdict: "fail",
          evidence: "AGENTS.md",
          reason: "No line asks a second agent to review every change.",
          excerpt:
            "The audit found no line that asks a second agent for a review.\nA line in AGENTS.md would be enough, such as:\n  A second agent reviews each change.",
        },
        merge: {
          verdict: "pass",
          evidence: "AGENTS.md",
          reason: "The agent follows the change to the end. The owner decides the merge.",
          excerpt:
            "- After you open a pull request, fix failed checks and answer comments until it is through.\n- The owner decides every merge.",
        },
      },
    },
    pocket: {
      name: "Pocket Ledger",
      label: "Synthetic example · missing AGENTS.md and a second review",
      blurb:
        "A tiny expense log with tests and CI, but no AGENTS.md and no second-agent review. Several rows fail because the instructions file is gone.",
      rows: {
        upkeep: {
          verdict: "fail",
          evidence: "no scheduled job in the repo",
          reason: "Nothing in CI wakes an agent to look for work, and no answer is on file.",
          excerpt:
            "Looked for a scheduled CI job that starts an agent.\nNone found. No .openfactory.json answer for upkeep.",
        },
        tools: {
          verdict: "asked",
          evidence: "outside the repo",
          reason:
            "Asked: error tracking is connected in a person’s account, which the repo cannot show.",
          excerpt:
            "No tool connection file in the repo.\nAsked because tools live in a person’s account, not in a shared file.",
        },
        principles: {
          verdict: "pass",
          evidence: "docs/principles.md",
          reason: "Product, design, and security pages are present.",
          excerpt:
            "## Product\nPersonal expenses only. No bank login.\n\n## Design\nOne amount, one note, one day.\n\n## Security\nThe ledger file never leaves this folder.",
        },
        instructions: {
          verdict: "fail",
          evidence: "AGENTS.md missing",
          reason: "There is no AGENTS.md, so agents have no shared commands.",
          excerpt:
            "Looked for AGENTS.md at the repo root.\nFile not found. CLAUDE.md is also missing.",
        },
        safety: {
          verdict: "fail",
          evidence: "no Ask first rules",
          reason: "Nothing in the repo says which actions must stop.",
          excerpt:
            "Looked for an Ask first heading or agent permission rules.\nNone found. Risky actions have no written stop.",
        },
        "fresh-copy": {
          verdict: "pass",
          evidence: "package-lock.json · .github/workflows/ci.yml",
          reason: "A fresh copy can install from the lockfile and run CI tests.",
          excerpt:
            "on: [push]\njobs:\n  test:\n    steps:\n      - uses: actions/checkout@v6\n      - run: npm ci && npm test",
        },
        "self-check": {
          verdict: "fail",
          evidence: "test/ledger.test.js",
          reason:
            "Tests exist, but nothing tells an agent how to run the app and see that a change works.",
          excerpt:
            "Found test/ledger.test.js.\nNo Check your work heading, verify skill, or command that starts the real ledger.",
        },
        "second-review": {
          verdict: "fail",
          evidence: "no second-review rule",
          reason: "No CI job, instruction, or factory file asks a second agent to review.",
          excerpt:
            "The audit found no line that asks a second agent for a review.\nPocket Ledger has no AGENTS.md and no review workflow.",
        },
        merge: {
          verdict: "fail",
          evidence: "no merge rules",
          reason: "Nothing says what the agent does after a change, or who decides the merge.",
          excerpt:
            "Looked for: follow the pull request until it is through.\nLooked for: who decides the merge.\nNeither line is in the repo.",
        },
      },
    },
  };

  const board = document.getElementById("board");
  const scoreEl = document.getElementById("score");
  const tallyEl = document.getElementById("tally");
  const nameEl = document.getElementById("project-name");
  const blurbEl = document.getElementById("project-blurb");
  const labelEl = document.getElementById("sample-label");
  const evidenceEl = document.getElementById("evidence");
  const evidenceTitle = document.getElementById("evidence-title");
  const evidenceFile = document.getElementById("evidence-file");
  const evidenceReason = document.getElementById("evidence-reason");
  const evidenceBody = document.getElementById("evidence-body");
  const closeBtn = document.getElementById("close-evidence");
  const sampleButtons = Array.from(document.querySelectorAll(".sample-btn"));

  let currentId = "harbor";
  let openRow = null;

  function counts(project) {
    const values = Object.values(project.rows);
    return {
      pass: values.filter((row) => row.verdict === "pass").length,
      fail: values.filter((row) => row.verdict === "fail").length,
      asked: values.filter((row) => row.verdict === "asked").length,
    };
  }

  function summaryText(tally) {
    const parts = [tally.pass + " of 9 pass"];
    if (tally.asked) parts.push(tally.asked + " asked");
    if (tally.fail) parts.push(tally.fail + " fail");
    return parts.join(", ");
  }

  function renderBoard() {
    const project = PROJECTS[currentId];
    const tally = counts(project);

    nameEl.textContent = project.name;
    blurbEl.textContent = project.blurb;
    labelEl.textContent = project.label;
    scoreEl.textContent = summaryText(tally);
    tallyEl.innerHTML =
      '<li class="pass">' +
      tally.pass +
      " pass</li>" +
      '<li class="fail">' +
      tally.fail +
      " fail</li>" +
      '<li class="asked">' +
      tally.asked +
      " asked</li>";

    board.innerHTML = STATIONS.map(function (station, index) {
      const rows = station.rows
        .map(function (rowId) {
          const row = project.rows[rowId];
          return (
            '<button type="button" class="row" data-row="' +
            rowId +
            '">' +
            '<div class="row-top">' +
            '<span class="row-id">' +
            rowId +
            "</span>" +
            '<span class="badge ' +
            row.verdict +
            '">' +
            row.verdict +
            "</span>" +
            "</div>" +
            '<p class="row-meaning">' +
            ROWS[rowId] +
            "</p>" +
            '<p class="row-evidence">' +
            row.evidence +
            "</p>" +
            "</button>"
          );
        })
        .join("");

      return (
        '<section class="station" aria-labelledby="station-' +
        station.id +
        '">' +
        '<p class="station-index">Station ' +
        (index + 1) +
        "</p>" +
        '<h2 id="station-' +
        station.id +
        '">' +
        station.name +
        "</h2>" +
        '<p class="station-copy">' +
        station.copy +
        "</p>" +
        '<div class="rows">' +
        rows +
        "</div>" +
        "</section>"
      );
    }).join("");
  }

  function showEvidence(rowId) {
    const project = PROJECTS[currentId];
    const row = project.rows[rowId];
    openRow = rowId;
    evidenceEl.hidden = false;
    evidenceTitle.textContent = rowId + " · " + row.verdict;
    evidenceFile.textContent = row.evidence;
    evidenceReason.textContent = row.reason;
    evidenceBody.textContent = row.excerpt;
    evidenceEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function hideEvidence() {
    openRow = null;
    evidenceEl.hidden = true;
  }

  function selectProject(id) {
    currentId = id;
    sampleButtons.forEach(function (btn) {
      const active = btn.dataset.project === id;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    hideEvidence();
    renderBoard();
  }

  sampleButtons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      selectProject(btn.dataset.project);
    });
  });

  board.addEventListener("click", function (event) {
    const rowBtn = event.target.closest(".row");
    if (!rowBtn) return;
    showEvidence(rowBtn.dataset.row);
  });

  closeBtn.addEventListener("click", hideEvidence);

  renderBoard();
})();
