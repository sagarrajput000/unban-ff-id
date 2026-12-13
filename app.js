/* FF ID Recovery - page flow */

const $ = (id) => document.getElementById(id);

const checkForm = $("check-form");
const checkBtn = $("check-btn");
const checkError = $("check-error");
const result = $("result");

const el = {
  id: $("r-id"),
  status: $("r-status"),
  reason: $("r-reason"),
  period: $("r-period"),
  note: $("r-note"),
  source: $("r-source"),
  clean: $("r-clean"),
  unbanBox: $("unban-box"),
  fee: $("r-fee"),
  feeBefore: $("r-fee-before"),
  feeNote: $("r-fee-note"),
  unbanBtn: $("unban-btn")
};

const flowForm = $("flow-form");
const flowPay = $("flow-pay");
const flowDone = $("flow-done");

const state = { uid: null, fee: 299, feeBefore: 1000 };

/* ---------- session timer ---------- */
(function sessionTimer(seconds = 15 * 60) {
  const wrap = $("session-time");
  const minEl = $("t-min");
  const secEl = $("t-sec");
  let left = seconds;

  const pad = (n) => String(n).padStart(2, "0");

  function tick() {
    minEl.textContent = pad(Math.floor(left / 60));
    secEl.textContent = pad(left % 60);
    wrap.classList.toggle("urgent", left <= 120);
    if (left <= 0) left = seconds;
    left -= 1;
  }

  tick();
  setInterval(tick, 1000);
})();

/* ---------- helpers ---------- */
function hideFlows() {
  [flowForm, flowPay, flowDone].forEach((f) => f.classList.remove("show"));
}

function showError(message) {
  checkError.textContent = message;
  checkError.hidden = !message;
}

function inr(n) {
  return "₹" + Number(n).toLocaleString("en-IN");
}

/* ---------- id check ---------- */
checkForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  showError("");

  const uid = $("uid").value.trim();

  if (!/^\d{6,15}$/.test(uid)) {
    showError("Enter a valid Free Fire ID (6 to 15 digits).");
    return;
  }

  state.uid = uid;
  hideFlows();
  checkBtn.disabled = true;
  checkBtn.textContent = "Checking…";

  try {
    const res = await fetch(`/api/check?uid=${encodeURIComponent(uid)}`);
    const data = await res.json();

    if (!res.ok) throw new Error(data.error || "Ban check failed. Try again.");
    renderResult(data);
  } catch (err) {
    showError(err.message || "Ban check failed. Try again.");
    result.classList.remove("show");
  } finally {
    checkBtn.disabled = false;
    checkBtn.textContent = "Check ID Status";
  }
});

function renderResult(data) {
  const banned = Boolean(data.banned);

  el.id.textContent = data.uid || state.uid;
  el.source.textContent = "Checked just now";
  el.status.textContent = banned ? "Banned" : "Not banned";
  el.status.className = "result-status " + (banned ? "banned" : "clean");

  el.reason.textContent = banned ? data.banReason || "Not shared by server" : "—";
  el.period.textContent = banned ? data.banDuration || "Not shared by server" : "—";
  el.note.textContent = data.note || "Verified";

  el.clean.hidden = banned;
  el.unbanBox.hidden = !banned || data.requestEnabled === false;

  state.fee = Number(data.fee) || 299;
  state.feeBefore = Number(data.feeBefore) || 1000;

  el.fee.textContent = inr(state.fee);
  el.feeBefore.textContent = inr(state.feeBefore);
  el.feeNote.textContent =
    data.feeNote ||
    "After the fee payment, your unban request is queued for review.";

  result.classList.add("show");
  result.scrollIntoView({ behavior: "smooth", block: "center" });
}

/* ---------- unban flow ---------- */
el.unbanBtn.addEventListener("click", () => {
  if (!state.uid) return;

  $("req-uid").value = state.uid;
  hideFlows();
  flowForm.classList.add("show");
  $("req-email").focus();
  flowForm.scrollIntoView({ behavior: "smooth", block: "center" });
});

$("request-form").addEventListener("submit", (event) => {
  event.preventDefault();

  const email = $("req-email").value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    $("req-email").focus();
    return;
  }

  $("pay-uid").textContent = state.uid;
  $("pay-amount").textContent = inr(state.fee);
  $("pay-total").textContent = inr(state.fee);

  const upi = new URLSearchParams({
    pa: "sagarpratap@fam",
    pn: "FF ID Recovery",
    am: (state.fee / 1).toFixed(2),
    cu: "INR",
    tn: `Unban request ${state.uid}`
  });
  $("upi-btn").href = "upi://pay?" + upi.toString();

  hideFlows();
  flowPay.classList.add("show");
  flowPay.scrollIntoView({ behavior: "smooth", block: "center" });
});

$("pay-form").addEventListener("submit", (event) => {
  event.preventDefault();

  const utr = $("utr").value.trim();
  if (!/^\d{12}$/.test(utr)) {
    $("utr").focus();
    return;
  }

  const ref =
    "FFR-" +
    state.uid.slice(-4) +
    "-" +
    Date.now().toString(36).toUpperCase().slice(-6);

  $("case-ref").textContent = ref;

  hideFlows();
  flowDone.classList.add("show");
  flowDone.scrollIntoView({ behavior: "smooth", block: "center" });
});

document.querySelectorAll("[data-close]").forEach((btn) => {
  btn.addEventListener("click", () => {
    hideFlows();
    $("unban-box").hidden = false;
  });
});

$("reset-btn").addEventListener("click", () => {
  $("uid").value = "";
  $("utr").value = "";
  $("request-form").reset();
  hideFlows();
  result.classList.remove("show");
  $("uid").focus();
  $("check").scrollIntoView({ behavior: "smooth" });
});
