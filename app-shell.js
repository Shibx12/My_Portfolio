export const STORAGE_KEYS = {
  profile: "firebaseProfile",
};

const LEGACY_STORAGE_KEYS = {
  profile: "googleProfile",
  accessToken: "googleAccessToken",
};

export const PORTFOLIO_CACHE_KEYS = {
  user: "portfolioStructure.firebaseCache",
  demo: "portfolioStructure.demoCache",
};

export const DEMO_PROFILE = {
  uid: "demo",
  sub: "demo",
  name: "Demo",
  email: "demo@local",
  picture: "",
  demo: true,
};

export const ROUTES = {
  landing: "index.html",
  login: "login.html",
  home: "index.html",
};

export const getStoredProfile = () => {
  const raw = localStorage.getItem(STORAGE_KEYS.profile);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

export const requireProfile = (loginPath = ROUTES.login) => {
  const profile = getStoredProfile();
  if (!profile) {
    window.location.replace(loginPath);
    return null;
  }
  return profile;
};

export const isDemoProfile = (profile = null) => {
  const candidate = profile?.demo || profile?.email ? profile : getStoredProfile();
  return Boolean(candidate?.demo === true || candidate?.email === DEMO_PROFILE.email);
};

export const getPortfolioCacheKey = (profile = null) =>
  isDemoProfile(profile) ? PORTFOLIO_CACHE_KEYS.demo : PORTFOLIO_CACHE_KEYS.user;

export const startDemoSession = (portfolioPayload = {}) => {
  localStorage.removeItem(LEGACY_STORAGE_KEYS.profile);
  localStorage.removeItem(LEGACY_STORAGE_KEYS.accessToken);
  localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(DEMO_PROFILE));
  localStorage.setItem(PORTFOLIO_CACHE_KEYS.demo, JSON.stringify(portfolioPayload));
  return DEMO_PROFILE;
};

export const getUserId = () => {
  const profile = getStoredProfile();
  if (isDemoProfile(profile)) return DEMO_PROFILE.uid;
  return profile?.uid || "missing-user-id";
};

export const clearSession = () => {
  localStorage.removeItem(STORAGE_KEYS.profile);
  localStorage.removeItem(LEGACY_STORAGE_KEYS.profile);
  localStorage.removeItem(LEGACY_STORAGE_KEYS.accessToken);
};

export const signOut = async (redirectTo = ROUTES.login) => {
  try {
    const [{ signOut: firebaseSignOut }, { auth }] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/10.12.3/firebase-auth.js"),
      import("./firebase-core.js"),
    ]);
    await firebaseSignOut(auth);
  } catch (err) {
    console.error("Failed to end Firebase session", err);
  } finally {
    clearSession();
    if (redirectTo) window.location.replace(redirectTo);
  }
};

export const getDisplayName = (profile = null) => {
  if (!profile) profile = getStoredProfile();
  return profile?.name || profile?.email || "Investor";
};

export const populateUserNames = (profile = null) => {
  const name = getDisplayName(profile);
  document.querySelectorAll("[data-user-name]").forEach((el) => {
    el.textContent = name;
  });
};

export const wireHeaderMenu = () => {
  const dropdown = document.querySelector("[data-dropdown]");
  const menu = document.querySelector("[data-settings-menu]");
  const toggle = document.querySelector("[data-user-toggle]");
  if (!dropdown || !menu || !toggle) return false;
  if (dropdown.dataset.bound === "true") return true;

  const closeDropdown = () => {
    dropdown.classList.add("hidden");
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Open account menu");
  };
  const handleToggle = (event) => {
    event.stopPropagation();
    dropdown.classList.toggle("hidden");
    const isOpen = !dropdown.classList.contains("hidden");
    toggle.setAttribute("aria-expanded", String(isOpen));
    toggle.setAttribute("aria-label", isOpen ? "Close account menu" : "Open account menu");
  };
  const handleDocClick = (event) => {
    if (!menu.contains(event.target)) closeDropdown();
  };

  toggle.addEventListener("click", handleToggle);
  document.addEventListener("click", handleDocClick);
  dropdown.dataset.bound = "true";
  return true;
};

export const wireSignOut = (redirectTo = ROUTES.login) => {
  const buttons = document.querySelectorAll("[data-signout]");
  if (!buttons.length) return false;
  buttons.forEach((btn) => {
    if (btn.dataset.signoutBound === "true") return;
    btn.dataset.signoutBound = "true";
    btn.dataset.signoutLabel = btn.textContent.trim() || "Logout";
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      btn.textContent = "Signing out…";
      try {
        await signOut(redirectTo);
      } catch (err) {
        console.error("Sign out failed", err);
        btn.disabled = false;
        btn.textContent = btn.dataset.signoutLabel;
      }
    });
  });
  return true;
};

let headerMarkupPromise = null;

const getHeaderMarkup = async () => {
  if (!headerMarkupPromise) {
    headerMarkupPromise = fetch("header.html?v=3", { cache: "no-store" })
      .then((res) => {
        if (!res.ok) throw new Error("Header fetch failed");
        return res.text();
      })
      .catch((err) => {
        headerMarkupPromise = null;
        throw err;
      });
  }
  return headerMarkupPromise;
};

export const loadHeader = async ({
  placeholderSelector = "[data-header-placeholder]",
  skip = false,
} = {}) => {
  if (skip) return null;
  const host = document.querySelector(placeholderSelector);
  if (!host || host.dataset.loaded === "true") {
    populateUserNames();
    wireHeaderMenu();
    wireSignOut();
    return host || null;
  }
  host.innerHTML = await getHeaderMarkup();
  host.dataset.loaded = "true";
  populateUserNames();
  wireHeaderMenu();
  wireSignOut();
  return host;
};
