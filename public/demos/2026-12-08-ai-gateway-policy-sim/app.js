"use strict";

var STORAGE_KEY = "aig-policy-sim-v1";

var MODELS = [
  "anthropic/claude-opus-4.5",
  "anthropic/claude-sonnet-4.5",
  "openai/gpt-5.4",
  "google/gemini-2.5-pro",
];

function seedState() {
  return {
    version: 1,
    identities: [
      {
        id: "maya",
        kind: "user",
        name: "Maya Chen",
        email: "maya@acme.dev",
        groups: ["engineering"],
      },
      {
        id: "alex",
        kind: "user",
        name: "Alex Rivera",
        email: "alex@vendor.io",
        groups: ["contractors"],
      },
      {
        id: "engineering",
        kind: "group",
        name: "Engineering",
      },
      {
        id: "contractors",
        kind: "group",
        name: "Contractors",
      },
    ],
    policies: [
      {
        id: "p-block",
        name: "Block contractors from Claude Opus",
        targetType: "group",
        targetId: "contractors",
        modelPattern: "anthropic/claude-opus-*",
        action: "block",
      },
      {
        id: "p-eng",
        name: "Engineering shared budget",
        targetType: "group",
        targetId: "engineering",
        modelPattern: "*",
        action: "cap",
        amountCents: 40000,
        spentCents: 12640,
        period: "monthly",
      },
      {
        id: "p-maya",
        name: "Maya's Opus daily cap",
        targetType: "identity",
        targetId: "maya",
        modelPattern: "anthropic/claude-opus-*",
        action: "cap",
        amountCents: 2500,
        spentCents: 2280,
        period: "daily",
      },
    ],
    request: {
      callerId: "maya",
      model: "anthropic/claude-opus-4.5",
      cost: "4.50",
    },
  };
}

function h(tag, props, children) {
  var node = document.createElement(tag);
  if (props) {
    Object.keys(props).forEach(function (key) {
      var value = props[key];
      if (value == null || value === false) return;
      if (key === "class") node.className = value;
      else node.setAttribute(key, String(value));
    });
  }
  var list = children == null ? [] : Array.isArray(children) ? children : [children];
  list.forEach(function (child) {
    if (child == null || child === false) return;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  });
  return node;
}

function formatMoney(cents) {
  var sign = cents < 0 ? "-" : "";
  var abs = Math.abs(cents);
  var dollars = Math.floor(abs / 100);
  var rem = abs % 100;
  return sign + "$" + dollars.toLocaleString("en-US") + "." + String(rem).padStart(2, "0");
}

function parseDollarsToCents(raw, allowZero) {
  var text = String(raw == null ? "" : raw).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  var parts = text.split(".");
  var cents = Number(parts[0]) * 100 + Number((parts[1] || "").padEnd(2, "0"));
  if (!Number.isInteger(cents) || cents > 100000000) return null;
  if (cents === 0 && !allowZero) return null;
  if (cents < 0) return null;
  return cents;
}

function periodLabel(period) {
  if (period === "daily") return "daily";
  if (period === "weekly") return "weekly";
  return "monthly";
}

function periodWhen(period) {
  if (period === "daily") return "today";
  if (period === "weekly") return "this week";
  return "this month";
}

function remainingCents(policy) {
  return Math.max(0, policy.amountCents - policy.spentCents);
}

function patternValid(pattern) {
  var value = pattern.trim();
  if (!value || value.length > 120) return false;
  if (value === "*") return true;
  if ((value.match(/\*/g) || []).length > 1) return false;
  if (value.includes("*") && !value.endsWith("*")) return false;
  var body = value.endsWith("*") ? value.slice(0, -1) : value;
  if (!body) return false;
  return /^[A-Za-z0-9._@/:+-]+$/.test(body);
}

function patternMatches(pattern, model) {
  var value = String(pattern || "").trim();
  if (value === "*") return true;
  if (value.endsWith("*")) return model.startsWith(value.slice(0, -1));
  return model === value;
}

function findIdentity(state, id) {
  return state.identities.find(function (identity) {
    return identity.id === id;
  });
}

function callerMatches(policy, caller) {
  if (!caller) return false;
  if (policy.targetType === "identity") {
    return caller.kind === "user" && caller.id === policy.targetId;
  }
  if (policy.targetType === "group") {
    if (caller.kind === "group") return caller.id === policy.targetId;
    return Array.isArray(caller.groups) && caller.groups.indexOf(policy.targetId) !== -1;
  }
  return false;
}

function specificity(policy) {
  var pattern = String(policy.modelPattern || "").trim();
  var modelScore = 0;
  if (pattern === "*") modelScore = 0;
  else if (pattern.endsWith("*")) modelScore = 100 + pattern.length;
  else modelScore = 200 + pattern.length;
  return (policy.targetType === "identity" ? 1000 : 0) + modelScore;
}

function mostSpecific(list) {
  return list.slice().sort(function (a, b) {
    var delta = specificity(b.policy) - specificity(a.policy);
    if (delta !== 0) return delta;
    return a.index - b.index;
  })[0];
}

function targetText(state, policy) {
  var identity = findIdentity(state, policy.targetId);
  var kind = policy.targetType === "group" ? "Group" : "Person";
  if (!identity) return kind + " · unknown";
  return kind + " · " + identity.name;
}

function evaluate(state) {
  var caller = findIdentity(state, state.request.callerId);
  var model = String(state.request.model || "").trim();
  var costCents = parseDollarsToCents(state.request.cost, false);
  var checked = state.policies.map(function (policy, index) {
    var modelOk = model ? patternMatches(policy.modelPattern, model) : false;
    var whoOk = callerMatches(policy, caller);
    var reason = "";
    if (!whoOk) reason = "Different caller";
    else if (!modelOk) reason = "Model does not match " + policy.modelPattern;
    return {
      policy: policy,
      index: index,
      matched: Boolean(caller && model && whoOk && modelOk),
      reason: reason,
    };
  });

  if (!caller || !model || costCents == null) {
    var problem = !caller ? "Choose a caller." : !model ? "Enter a model id." : "Enter a cost greater than zero, such as 4.50.";
    return {
      status: "invalid",
      via: "invalid",
      title: "Check the request",
      code: "—",
      decider: null,
      message: problem,
      costCents: costCents,
      matched: [],
      skipped: [],
      recordable: false,
    };
  }

  var matched = checked.filter(function (item) {
    return item.matched;
  });
  var skipped = checked.filter(function (item) {
    return !item.matched;
  });

  if (matched.length === 0) {
    return {
      status: "allowed",
      via: "default",
      title: "Allowed",
      code: "200 · default",
      decider: null,
      message: "No policy matched. Default allow.",
      costCents: costCents,
      matched: [],
      skipped: skipped,
      recordable: false,
    };
  }

  var blocks = matched.filter(function (item) {
    return item.policy.action === "block";
  });
  if (blocks.length) {
    return {
      status: "blocked",
      via: "block",
      title: "Blocked",
      code: "403 · block",
      decider: mostSpecific(blocks),
      message: "The request is blocked. The matched block policy rejects this caller on this model, and spend is not recorded.",
      costCents: costCents,
      matched: matched,
      skipped: skipped,
      recordable: false,
    };
  }

  var caps = matched.filter(function (item) {
    return item.policy.action === "cap";
  });
  if (caps.length) {
    var failing = caps.filter(function (item) {
      return costCents > remainingCents(item.policy);
    });
    if (failing.length) {
      var capHit = mostSpecific(failing);
      var left = remainingCents(capHit.policy);
      return {
        status: "capped",
        via: "cap",
        title: "Capped",
        code: "429 · spend cap",
        decider: capHit,
        message:
          formatMoney(costCents) +
          " is more than the " +
          formatMoney(left) +
          " left " +
          periodWhen(capHit.policy.period) +
          ". The request is rejected and the budget stays unchanged.",
        costCents: costCents,
        matched: matched,
        skipped: skipped,
        recordable: false,
      };
    }
    var capOk = mostSpecific(caps);
    return {
      status: "allowed",
      via: "cap",
      title: "Allowed",
      code: "200 · under cap",
      decider: capOk,
      message:
        "The request is allowed. " +
        formatMoney(costCents) +
        " fits in the " +
        formatMoney(remainingCents(capOk.policy)) +
        " left " +
        periodWhen(capOk.policy.period) +
        " on " +
        capOk.policy.name +
        ".",
      costCents: costCents,
      matched: matched,
      skipped: skipped,
      recordable: true,
    };
  }

  var allows = matched.filter(function (item) {
    return item.policy.action === "allow";
  });
  var allowHit = allows.length ? mostSpecific(allows) : null;
  if (!allowHit) {
    return {
      status: "allowed",
      via: "default",
      title: "Allowed",
      code: "200 · default",
      decider: null,
      message: "No policy matched. Default allow.",
      costCents: costCents,
      matched: [],
      skipped: skipped,
      recordable: false,
    };
  }
  return {
    status: "allowed",
    via: "allow",
    title: "Allowed",
    code: "200 · allow",
    decider: allowHit,
    message: "The request is allowed by " + allowHit.policy.name + ". That policy has no spend cap.",
    costCents: costCents,
    matched: matched,
    skipped: skipped,
    recordable: false,
  };
}

function loadState() {
  try {
    var raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return seedState();
    var data = JSON.parse(raw);
    if (!data || data.version !== 1 || !Array.isArray(data.identities) || !Array.isArray(data.policies) || !data.request) {
      return seedState();
    }
    var identitiesOk = data.identities.every(function (identity) {
      return identity && (identity.kind === "user" || identity.kind === "group") && identity.id && identity.name;
    });
    var policiesOk = data.policies.every(function (policy) {
      return policy && policy.id && policy.name && policy.targetId && policy.modelPattern && policy.action;
    });
    if (!identitiesOk || !policiesOk) return seedState();
    return data;
  } catch (err) {
    return seedState();
  }
}

function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    /* private mode or a full disk — the page still works in memory */
  }
}

var state = loadState();

var identityForm = document.getElementById("identity-form");
var identityList = document.getElementById("identity-list");
var identityError = document.getElementById("identity-error");
var identityTitle = document.getElementById("identity-form-title");
var groupHint = document.getElementById("group-hint");
var modelList = document.getElementById("model-list");
var policyForm = document.getElementById("policy-form");
var policyList = document.getElementById("policy-list");
var policyError = document.getElementById("policy-error");
var policyTitle = document.getElementById("policy-form-title");
var capFields = document.getElementById("cap-fields");
var callerSelect = document.getElementById("caller");
var modelInput = document.getElementById("model");
var costInput = document.getElementById("cost");
var decisionEl = document.getElementById("decision");
var recordBtn = document.getElementById("record-btn");
var recordHint = document.getElementById("record-hint");

function showError(node, message) {
  if (!message) {
    node.hidden = true;
    node.textContent = "";
    return;
  }
  node.hidden = false;
  node.textContent = message;
}

function slug(value) {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
}

function uniqueId(base) {
  var id = base || "id";
  var n = 2;
  var taken = function (candidate) {
    return state.identities.some(function (item) {
      return item.id === candidate;
    });
  };
  if (!taken(id)) return id;
  while (taken(id + "-" + n)) n += 1;
  return id + "-" + n;
}

function groupIds() {
  return state.identities
    .filter(function (identity) {
      return identity.kind === "group";
    })
    .map(function (identity) {
      return identity.id;
    });
}

function syncIdentityFields() {
  var isUser = identityForm.elements.kind.value === "user";
  identityForm.querySelectorAll("[data-user-only]").forEach(function (node) {
    node.hidden = !isUser;
  });
  var ids = groupIds();
  groupHint.textContent = isUser
    ? "Group ids: " + (ids.length ? ids.join(", ") : "none yet — add a group first.")
    : "A group is a shared target. People list its id to join it.";
}

function openIdentityForm(id) {
  var existing = id ? findIdentity(state, id) : null;
  identityForm.hidden = false;
  identityForm.dataset.mode = existing ? "edit" : "new";
  identityTitle.textContent = existing ? "Edit identity" : "New identity";
  identityForm.elements.identityId.value = existing ? existing.id : "";
  identityForm.elements.kind.value = existing ? existing.kind : "user";
  identityForm.elements.kind.disabled = Boolean(existing);
  identityForm.elements.name.value = existing ? existing.name : "";
  identityForm.elements.email.value = existing && existing.email ? existing.email : "";
  identityForm.elements.groups.value = existing && existing.groups ? existing.groups.join(", ") : "";
  showError(identityError, "");
  syncIdentityFields();
  identityForm.elements.name.focus();
}

function closeIdentityForm() {
  identityForm.hidden = true;
  identityForm.elements.kind.disabled = false;
  showError(identityError, "");
}

function parseGroupField(raw) {
  var parts = String(raw || "")
    .split(",")
    .map(function (part) {
      return part.trim();
    })
    .filter(Boolean);
  var known = groupIds();
  var ids = [];
  for (var i = 0; i < parts.length; i += 1) {
    var found = null;
    for (var j = 0; j < known.length; j += 1) {
      if (known[j].toLowerCase() === parts[i].toLowerCase()) found = known[j];
    }
    if (!found) {
      return {
        error:
          "Unknown group \"" +
          parts[i] +
          "\". Add it as a group first. Current groups: " +
          (known.join(", ") || "none") +
          ".",
      };
    }
    if (ids.indexOf(found) === -1) ids.push(found);
  }
  return { ids: ids };
}

function saveIdentity(event) {
  event.preventDefault();
  var kind = identityForm.elements.kind.value === "group" ? "group" : "user";
  var name = identityForm.elements.name.value.trim();
  if (!name) {
    showError(identityError, "Enter a name.");
    return;
  }
  var editingId = identityForm.elements.identityId.value;
  if (kind === "group") {
    if (editingId) {
      var group = findIdentity(state, editingId);
      if (!group) return;
      group.name = name;
    } else {
      var id = uniqueId(slug(name) || "group");
      state.identities.push({ id: id, kind: "group", name: name });
    }
  } else {
    var email = identityForm.elements.email.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showError(identityError, "Enter an email like maya@acme.dev.");
      return;
    }
    var parsed = parseGroupField(identityForm.elements.groups.value);
    if (parsed.error) {
      showError(identityError, parsed.error);
      return;
    }
    if (editingId) {
      var user = findIdentity(state, editingId);
      if (!user) return;
      user.name = name;
      user.email = email;
      user.groups = parsed.ids;
    } else {
      var local = email.split("@")[0];
      state.identities.push({
        id: uniqueId(slug(local) || "user"),
        kind: "user",
        name: name,
        email: email,
        groups: parsed.ids,
      });
    }
  }
  closeIdentityForm();
  if (policyForm.hidden === false) fillTargets(policyForm.elements.targetId.value);
  refresh();
}

function deleteIdentity(id) {
  var identity = findIdentity(state, id);
  if (!identity) return;
  state.identities = state.identities.filter(function (item) {
    return item.id !== id;
  });
  if (identity.kind === "group") {
    state.identities.forEach(function (item) {
      if (!item.groups) return;
      item.groups = item.groups.filter(function (groupId) {
        return groupId !== id;
      });
    });
  }
  if (state.request.callerId === id) {
    state.request.callerId = state.identities.length ? state.identities[0].id : "";
    callerSelect.value = state.request.callerId;
  }
  if (policyForm.hidden === false) fillTargets(policyForm.elements.targetId.value);
  refresh();
}

function renderIdentities() {
  identityList.replaceChildren();
  if (!state.identities.length) {
    identityList.append(h("li", { class: "empty" }, "Add a person or a group to call the gateway."));
    return;
  }
  state.identities.forEach(function (identity) {
    var meta =
      identity.kind === "group"
        ? "Group · " + identity.id
        : identity.email + (identity.groups && identity.groups.length ? " · " + identity.groups.join(", ") : " · no group");
    var main = h("button", { type: "button", class: "id-main", "data-action": "use", "data-id": identity.id }, [
      h("span", { class: "name" }, identity.name),
      h("span", { class: "meta" }, meta),
    ]);
    var actions = h("div", { class: "card-actions" }, [
      h("button", { type: "button", "data-action": "edit", "data-id": identity.id }, "Edit"),
      h("button", { type: "button", class: "danger", "data-action": "delete", "data-id": identity.id }, "Delete"),
    ]);
    identityList.append(
      h("li", { class: "card id-card" + (identity.id === state.request.callerId ? " is-on" : "") }, [main, actions])
    );
  });
}

function renderModels() {
  modelList.replaceChildren();
  MODELS.forEach(function (model) {
    var pressed = modelInput.value.trim() === model;
    modelList.append(
      h("li", null, [
        h(
          "button",
          {
            type: "button",
            class: "card model-pick" + (pressed ? " is-on" : ""),
            "data-model": model,
            "aria-label": "Use " + model + " in the test request",
            "aria-pressed": pressed ? "true" : "false",
          },
          [h("span", { class: "model-id" }, model)]
        ),
      ])
    );
  });
}

function fillCallerSelect() {
  var current = state.request.callerId;
  callerSelect.replaceChildren();
  state.identities.forEach(function (identity) {
    var option = h("option", { value: identity.id }, identity.kind === "group" ? identity.name + " (group)" : identity.name);
    callerSelect.append(option);
  });
  if (findIdentity(state, current)) callerSelect.value = current;
  else if (state.identities[0]) {
    state.request.callerId = state.identities[0].id;
    callerSelect.value = state.request.callerId;
  }
}

function fillTargets(selectedId) {
  var select = policyForm.elements.targetId;
  var keep = selectedId || select.value;
  select.replaceChildren();
  function addGroup(label, kind) {
    var group = h("optgroup", { label: label });
    state.identities
      .filter(function (identity) {
        return identity.kind === kind;
      })
      .forEach(function (identity) {
        group.append(h("option", { value: identity.id }, identity.name));
      });
    if (group.children.length) select.append(group);
  }
  addGroup("People", "user");
  addGroup("Groups", "group");
  if (keep && findIdentity(state, keep)) select.value = keep;
}

function syncCapFields() {
  capFields.hidden = policyForm.elements.action.value !== "cap";
}

function openPolicyForm(id) {
  var existing = id
    ? state.policies.find(function (policy) {
        return policy.id === id;
      })
    : null;
  policyForm.hidden = false;
  policyTitle.textContent = existing ? "Edit policy" : "New policy";
  policyForm.elements.policyId.value = existing ? existing.id : "";
  policyForm.elements.name.value = existing ? existing.name : "";
  fillTargets(existing ? existing.targetId : "");
  policyForm.elements.modelPattern.value = existing ? existing.modelPattern : "";
  policyForm.elements.action.value = existing ? existing.action : "cap";
  policyForm.elements.amount.value =
    existing && existing.action === "cap" ? (existing.amountCents / 100).toFixed(2) : "";
  policyForm.elements.spent.value =
    existing && existing.action === "cap" ? (existing.spentCents / 100).toFixed(2) : "0.00";
  policyForm.elements.period.value = existing && existing.period ? existing.period : "monthly";
  showError(policyError, "");
  syncCapFields();
  policyForm.elements.name.focus();
}

function closePolicyForm() {
  policyForm.hidden = true;
  showError(policyError, "");
}

function savePolicy(event) {
  event.preventDefault();
  var name = policyForm.elements.name.value.trim();
  var targetId = policyForm.elements.targetId.value;
  var target = findIdentity(state, targetId);
  var modelPattern = policyForm.elements.modelPattern.value.trim();
  var action = policyForm.elements.action.value;
  if (!name) {
    showError(policyError, "Enter a policy name.");
    return;
  }
  if (!target) {
    showError(policyError, "Choose a person or a group.");
    return;
  }
  if (!patternValid(modelPattern)) {
    showError(policyError, "Use an exact model id, *, or a prefix wildcard ending in *.");
    return;
  }
  if (action !== "allow" && action !== "block" && action !== "cap") {
    showError(policyError, "Choose allow, block, or spend cap.");
    return;
  }
  var policy = {
    id: policyForm.elements.policyId.value || "p-" + Math.random().toString(36).slice(2, 8),
    name: name,
    targetType: target.kind === "group" ? "group" : "identity",
    targetId: target.id,
    modelPattern: modelPattern,
    action: action,
  };
  if (action === "cap") {
    var amount = parseDollarsToCents(policyForm.elements.amount.value, false);
    var spent = parseDollarsToCents(policyForm.elements.spent.value, true);
    if (amount == null) {
      showError(policyError, "Enter a budget greater than zero, such as 25.00.");
      return;
    }
    if (spent == null) {
      showError(policyError, "Enter already-spent as a number, or 0.");
      return;
    }
    policy.amountCents = amount;
    policy.spentCents = spent;
    policy.period = policyForm.elements.period.value || "monthly";
  }
  var index = state.policies.findIndex(function (item) {
    return item.id === policy.id;
  });
  if (index === -1) state.policies.push(policy);
  else state.policies[index] = policy;
  closePolicyForm();
  refresh();
}

function deletePolicy(id) {
  state.policies = state.policies.filter(function (policy) {
    return policy.id !== id;
  });
  if (policyForm.elements.policyId.value === id) closePolicyForm();
  refresh();
}

function renderPolicies(result) {
  var deciderId = result && result.decider ? result.decider.policy.id : "";
  policyList.replaceChildren();
  if (!state.policies.length) {
    policyList.append(h("li", { class: "empty" }, "No policies yet. A request with no match is allowed by default."));
    return;
  }
  state.policies.forEach(function (policy) {
    var actionLabel = policy.action === "cap" ? "Spend cap" : policy.action === "block" ? "Block" : "Allow";
    var top = h("div", { class: "policy-top" }, [
      h("span", { class: "pill " + (policy.action === "cap" ? "cap" : policy.action) }, actionLabel),
      h("div", { class: "policy-actions" }, [
        h("button", { type: "button", class: "linkish", "data-action": "edit", "data-id": policy.id }, "Edit"),
        h("button", { type: "button", class: "linkish danger", "data-action": "delete", "data-id": policy.id }, "Delete"),
      ]),
    ]);
    var bits = [
      top,
      h("p", { class: "policy-name" }, policy.name),
      h("p", { class: "meta" }, targetText(state, policy)),
      h("p", { class: "pattern" }, policy.modelPattern),
    ];
    if (policy.action === "cap") {
      var left = remainingCents(policy);
      var pct = policy.amountCents > 0 ? Math.min(100, Math.round((policy.spentCents / policy.amountCents) * 100)) : 0;
      var fill = h("span");
      fill.style.width = pct + "%";
      var meter = h("div", { class: "meter" + (pct >= 85 ? " is-hot" : ""), role: "img", "aria-label": pct + " percent of budget used" }, [fill]);
      bits.push(meter);
      bits.push(
        h(
          "p",
          { class: "budget-line" },
          formatMoney(policy.spentCents) +
            " spent · " +
            formatMoney(left) +
            " left of " +
            formatMoney(policy.amountCents) +
            " " +
            periodLabel(policy.period)
        )
      );
    }
    policyList.append(h("li", { class: "card" + (policy.id === deciderId ? " is-on" : "") }, bits));
  });
}

function alsoLine(item) {
  var policy = item.policy;
  if (policy.action === "cap") {
    return policy.name + " — " + formatMoney(remainingCents(policy)) + " left " + periodWhen(policy.period);
  }
  if (policy.action === "block") return policy.name + " — block";
  return policy.name + " — allow, no cap";
}

function renderDecision(result) {
  decisionEl.dataset.status = result.status === "invalid" ? "" : result.status;
  decisionEl.replaceChildren();
  decisionEl.append(
    h("div", { class: "decision-kicker" }, [
      h("span", null, result.code),
      result.decider ? h("span", null, "Matched policy") : h("span", null, "No match"),
    ])
  );
  decisionEl.append(h("p", { class: "status-word" }, result.title));

  if (result.decider) {
    decisionEl.append(h("p", { class: "policy-name" }, result.decider.policy.name));
    decisionEl.append(
      h(
        "p",
        { class: "meta" },
        targetText(state, result.decider.policy) + " · " + result.decider.policy.modelPattern
      )
    );
  } else if (result.via === "default") {
    decisionEl.append(h("p", { class: "policy-name" }, "No policy matched."));
  }

  decisionEl.append(h("h3", null, "Remaining budget"));
  var caps = result.matched.filter(function (item) {
    return item.policy.action === "cap";
  });
  if (result.decider && result.decider.policy.action === "cap") {
    var policy = result.decider.policy;
    decisionEl.append(h("p", { class: "remain" }, formatMoney(remainingCents(policy))));
    decisionEl.append(
      h(
        "p",
        { class: "meta" },
        "of " +
          formatMoney(policy.amountCents) +
          " " +
          periodLabel(policy.period) +
          " · " +
          formatMoney(policy.spentCents) +
          " spent · request " +
          formatMoney(result.costCents)
      )
    );
    var pct = policy.amountCents > 0 ? Math.min(100, Math.round((policy.spentCents / policy.amountCents) * 100)) : 0;
    var fill = h("span");
    fill.style.width = pct + "%";
    decisionEl.append(h("div", { class: "meter" + (result.status === "capped" || pct >= 85 ? " is-hot" : "") }, [fill]));
  } else if (caps.length) {
    decisionEl.append(h("p", { class: "remain" }, formatMoney(remainingCents(caps[0].policy))));
    decisionEl.append(h("p", { class: "meta" }, caps[0].policy.name + " · unchanged, because this decision does not draw on it"));
  } else {
    decisionEl.append(h("p", { class: "remain" }, "—"));
    decisionEl.append(h("p", { class: "meta" }, "No spend cap applies to this caller and model."));
  }

  decisionEl.append(h("p", { class: "note" }, result.message));

  var others = result.matched.filter(function (item) {
    return !result.decider || item.policy.id !== result.decider.policy.id;
  });
  if (others.length) {
    decisionEl.append(h("h3", null, "Also matched"));
    decisionEl.append(
      h(
        "ul",
        { class: "also" },
        others.map(function (item) {
          return h("li", null, alsoLine(item));
        })
      )
    );
  }

  if (result.skipped.length) {
    var details = h("details", null, [
      h("summary", null, "Did not match (" + result.skipped.length + ")"),
    ]);
    details.append(
      h(
        "ul",
        { class: "also" },
        result.skipped.map(function (item) {
          return h("li", null, item.policy.name + " — " + item.reason);
        })
      )
    );
    decisionEl.append(details);
  }

  recordBtn.disabled = !result.recordable;
  if (result.recordable) {
    recordHint.textContent =
      "Record spend adds " +
      formatMoney(result.costCents) +
      " to every matching spend cap. The reset period is a label here — numbers change only when you record or edit them.";
  } else if (result.status === "capped") {
    recordHint.textContent = "Nothing recorded. The request does not fit the cap.";
  } else if (result.status === "blocked") {
    recordHint.textContent = "Nothing recorded. The request is blocked.";
  } else if (result.via === "default") {
    recordHint.textContent = "No spend cap to draw from.";
  } else if (result.via === "allow") {
    recordHint.textContent = "This allow has no budget to draw from.";
  } else {
    recordHint.textContent = "Fix the request to test it.";
  }
}

function readRequest() {
  state.request.callerId = callerSelect.value;
  state.request.model = modelInput.value.trim();
  state.request.cost = costInput.value.trim();
}

function refresh() {
  fillCallerSelect();
  renderIdentities();
  renderModels();
  var result = evaluate(state);
  renderPolicies(result);
  renderDecision(result);
  saveState(state);
}

function useModel(model) {
  modelInput.value = model;
  state.request.model = model;
  refresh();
}

function useCaller(id) {
  state.request.callerId = id;
  callerSelect.value = id;
  refresh();
}

function recordSpend() {
  var result = evaluate(state);
  if (!result.recordable) return;
  result.matched.forEach(function (item) {
    if (item.policy.action === "cap") item.policy.spentCents += result.costCents;
  });
  refresh();
}

function resetSample() {
  state = seedState();
  closeIdentityForm();
  closePolicyForm();
  callerSelect.value = state.request.callerId;
  modelInput.value = state.request.model;
  costInput.value = state.request.cost;
  refresh();
}

function assertSeed() {
  var sample = seedState();
  var capped = evaluate(sample);
  if (capped.status !== "capped" || !capped.decider || capped.decider.policy.id !== "p-maya") {
    console.error("Seed request should be capped by Maya's daily policy.");
  }
  sample.request = { callerId: "alex", model: "anthropic/claude-opus-4.5", cost: "1.80" };
  var blocked = evaluate(sample);
  if (blocked.status !== "blocked" || !blocked.decider || blocked.decider.policy.id !== "p-block") {
    console.error("Contractor Opus request should be blocked.");
  }
  sample.request = { callerId: "alex", model: "openai/gpt-5.4", cost: "0.20" };
  var fallback = evaluate(sample);
  if (fallback.status !== "allowed" || fallback.via !== "default") {
    console.error("Unmatched request should default to allow.");
  }
  sample.request = { callerId: "maya", model: "anthropic/claude-sonnet-4.5", cost: "0.40" };
  var team = evaluate(sample);
  if (team.status !== "allowed" || !team.decider || team.decider.policy.id !== "p-eng") {
    console.error("Sonnet should be allowed on the engineering budget.");
  }
  sample.request = { callerId: "maya", model: "anthropic/claude-opus-4.5", cost: "1.00" };
  var small = evaluate(sample);
  if (small.status !== "allowed" || !small.decider || small.decider.policy.id !== "p-maya") {
    console.error("A $1 Opus call should fit Maya's remaining daily cap.");
  }
}

document.getElementById("add-identity-btn").addEventListener("click", function () {
  openIdentityForm(null);
});
document.getElementById("identity-cancel").addEventListener("click", closeIdentityForm);
identityForm.addEventListener("submit", saveIdentity);
identityForm.elements.kind.addEventListener("change", syncIdentityFields);
identityList.addEventListener("click", function (event) {
  var button = event.target.closest("button");
  if (!button) return;
  var id = button.getAttribute("data-id");
  var action = button.getAttribute("data-action");
  if (action === "use") useCaller(id);
  if (action === "edit") openIdentityForm(id);
  if (action === "delete") deleteIdentity(id);
});

document.getElementById("add-policy-btn").addEventListener("click", function () {
  openPolicyForm(null);
});
document.getElementById("policy-cancel").addEventListener("click", closePolicyForm);
policyForm.addEventListener("submit", savePolicy);
policyForm.elements.action.addEventListener("change", syncCapFields);
policyList.addEventListener("click", function (event) {
  var button = event.target.closest("button");
  if (!button) return;
  var id = button.getAttribute("data-id");
  var action = button.getAttribute("data-action");
  if (action === "edit") openPolicyForm(id);
  if (action === "delete") deletePolicy(id);
});

modelList.addEventListener("click", function (event) {
  var button = event.target.closest("button");
  if (!button) return;
  useModel(button.getAttribute("data-model"));
});

document.getElementById("test-form").addEventListener("submit", function (event) {
  event.preventDefault();
  readRequest();
  refresh();
});
callerSelect.addEventListener("change", function () {
  readRequest();
  refresh();
});
modelInput.addEventListener("input", function () {
  readRequest();
  refresh();
});
costInput.addEventListener("input", function () {
  readRequest();
  refresh();
});
recordBtn.addEventListener("click", recordSpend);
document.getElementById("reset-btn").addEventListener("click", resetSample);

modelInput.value = state.request.model || "";
costInput.value = state.request.cost || "";
try {
  assertSeed();
} catch (err) {
  console.error(err);
}
refresh();
