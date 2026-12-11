const byId = id => document.getElementById(id);

const SESSION_KEY = "city311_session";
const REMEMBER_KEY = "city311_remembered_email";

const form = byId("auth-form");
const titleEl = byId("auth-title");
const subtitleEl = byId("auth-subtitle");
const alertBox = byId("auth-alert");
const nameWrap = byId("name-field-wrap");
const nameInput = byId("auth-name");
const emailInput = byId("auth-email");
const passwordWrap = byId("password-field-wrap");
const passwordInput = byId("auth-password");
const togglePasswordBtn = byId("toggle-password");
const eyeOffIcon = byId("eye-off-icon");
const eyeOnIcon = byId("eye-on-icon");
const optionsRow = byId("form-options");
const rememberCheck = byId("remember-me");
const forgotBtn = byId("forgot-btn");
const submitBtn = byId("submit-btn");
const oauthSection = byId("oauth-section");
const googleBtn = byId("google-btn");
const switchPrompt = byId("switch-prompt");
const switchModeBtn = byId("switch-mode-btn");

let mode = "signin"; // "signin" | "signup" | "forgot"

function showAlert(message, type = "error") {
  alertBox.hidden = false;
  alertBox.className = `auth-alert ${type === "info" ? "is-info" : "is-error"}`;
  alertBox.textContent = message;
}

function clearAlert() {
  alertBox.hidden = true;
  alertBox.textContent = "";
  for (const box of document.querySelectorAll(".field-box")) {
    box.classList.remove("has-error");
  }
}

function setMode(nextMode) {
  mode = nextMode;
  clearAlert();

  if (mode === "signin") {
    titleEl.textContent = "Sign In";
    subtitleEl.textContent = "Access your City 311 dashboard";
    nameWrap.hidden = true;
    passwordWrap.hidden = false;
    optionsRow.hidden = false;
    oauthSection.hidden = false;
    submitBtn.textContent = "Sign In";
    switchPrompt.textContent = "Don\u2019t have an account?";
    switchModeBtn.textContent = "Sign Up";
    passwordInput.autocomplete = "current-password";
  } else if (mode === "signup") {
    titleEl.textContent = "Create Account";
    subtitleEl.textContent = "Set up local access to City 311 Service Review";
    nameWrap.hidden = false;
    passwordWrap.hidden = false;
    optionsRow.hidden = true;
    oauthSection.hidden = false;
    submitBtn.textContent = "Create Account";
    switchPrompt.textContent = "Already have an account?";
    switchModeBtn.textContent = "Sign In";
    passwordInput.autocomplete = "new-password";
  } else {
    titleEl.textContent = "Reset Password";
    subtitleEl.textContent = "Enter your email to receive reset guidance";
    nameWrap.hidden = true;
    passwordWrap.hidden = true;
    optionsRow.hidden = true;
    oauthSection.hidden = true;
    submitBtn.textContent = "Send Reset Link";
    switchPrompt.textContent = "Remembered your password?";
    switchModeBtn.textContent = "Back to Sign In";
  }
}

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function saveSessionAndEnter(session) {
  const payload = JSON.stringify({
    ...session,
    signedInAt: new Date().toISOString(),
  });
  if (rememberCheck.checked || session.remember) {
    localStorage.setItem(SESSION_KEY, payload);
    localStorage.setItem(REMEMBER_KEY, session.email);
  } else {
    sessionStorage.setItem(SESSION_KEY, payload);
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(REMEMBER_KEY);
  }
  window.location.href = "index.html";
}

togglePasswordBtn.addEventListener("click", () => {
  const show = passwordInput.type === "password";
  passwordInput.type = show ? "text" : "password";
  eyeOffIcon.hidden = show;
  eyeOnIcon.hidden = !show;
  togglePasswordBtn.setAttribute("aria-pressed", String(show));
  togglePasswordBtn.setAttribute("aria-label", show ? "Hide password" : "Show password");
});

switchModeBtn.addEventListener("click", () => {
  setMode(mode === "signin" ? "signup" : "signin");
});

forgotBtn.addEventListener("click", () => {
  setMode("forgot");
});

form.addEventListener("submit", event => {
  event.preventDefault();
  clearAlert();

  const email = emailInput.value.trim();
  const password = passwordInput.value;
  const name = nameInput.value.trim();

  if (mode === "signup" && name.length < 2) {
    nameInput.closest(".field-box").classList.add("has-error");
    showAlert("Please enter your full name (at least 2 characters).");
    nameInput.focus();
    return;
  }

  if (!validEmail(email)) {
    emailInput.closest(".field-box").classList.add("has-error");
    showAlert("Please enter a valid email address.");
    emailInput.focus();
    return;
  }

  if (mode === "forgot") {
    showAlert(
      `If a local account exists for ${email}, reset instructions have been prepared. This static demo runs locally in your browser.`,
      "info"
    );
    return;
  }

  if (password.length < 6) {
    passwordInput.closest(".field-box").classList.add("has-error");
    showAlert("Please enter a password with at least 6 characters.");
    passwordInput.focus();
    return;
  }

  const displayName = mode === "signup"
    ? name
    : email.split("@")[0].replace(/[._-]+/g, " ").replace(/\b\w/g, c => c.toUpperCase());

  saveSessionAndEnter({
    email,
    name: displayName,
    provider: "password",
    remember: rememberCheck.checked,
  });
});

googleBtn.addEventListener("click", () => {
  clearAlert();
  saveSessionAndEnter({
    email: "operations.analyst@city311.local",
    name: "Operations Analyst",
    provider: "google-local",
    remember: rememberCheck.checked,
  });
});

// Pre-fill remembered email if present
const remembered = localStorage.getItem(REMEMBER_KEY);
if (remembered) {
  emailInput.value = remembered;
  rememberCheck.checked = true;
}

const initialHash = location.hash.replace(/^#/, "");
if (initialHash === "signup" || initialHash === "forgot") {
  setMode(initialHash);
} else {
  setMode("signin");
}
