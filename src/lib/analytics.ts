const measurementId = "G-J3HZ2VXMMH";
const preferenceKey = "pnd-analytics-consent";
const disableKey = `ga-disable-${measurementId}`;
type Choice = "granted" | "denied";
const defaultChoice: Choice = "granted";

let choice: Choice | undefined;
let lastPage = "";
let tagStarted = false;

function productionSite() {
  return ["pravonadlanu.com", "www.pravonadlanu.com"].includes(
    location.hostname,
  );
}

function gtag(...command: unknown[]): void;
function gtag() {
  const target = window as Window & { dataLayer?: IArguments[] };
  // The Google tag recognizes commands pushed as arguments objects.
  // eslint-disable-next-line prefer-rest-params
  (target.dataLayer ??= []).push(arguments);
}

export function getAnalyticsChoice() {
  if (choice !== undefined) return choice;
  try {
    const stored = localStorage.getItem(preferenceKey);
    choice =
      stored === "granted" || stored === "denied" ? stored : defaultChoice;
  } catch {
    choice = defaultChoice;
  }
  return choice;
}

function applyAnalyticsChoice() {
  if (!productionSite()) return;
  const granted = getAnalyticsChoice() === "granted";
  Object.assign(window, { [disableKey]: !granted });
  if (granted || !tagStarted) return;
  lastPage = "";
  for (const name of ["_ga", `_ga_${measurementId.slice(2)}`]) {
    const expired = `${name}=; Max-Age=0; Path=/; Secure`;
    document.cookie = expired;
    document.cookie = `${expired}; Domain=${location.hostname}`;
  }
}

export function saveAnalyticsChoice(value: Choice) {
  choice = value;
  try {
    localStorage.setItem(preferenceKey, value);
  } catch {
    // The current page can still honor the choice when storage is unavailable.
  }
  applyAnalyticsChoice();
  window.dispatchEvent(new Event(preferenceKey));
}

export function subscribeAnalyticsChoice(notify: () => void) {
  function sync(event: StorageEvent) {
    if (event.key !== preferenceKey && event.key !== null) return;
    choice = undefined;
    applyAnalyticsChoice();
    notify();
  }
  window.addEventListener("storage", sync);
  window.addEventListener(preferenceKey, notify);
  return () => {
    window.removeEventListener("storage", sync);
    window.removeEventListener(preferenceKey, notify);
  };
}

function referrer() {
  if (lastPage) return lastPage;
  if (!document.referrer) return "";
  const from = new URL(document.referrer);
  return from.origin === location.origin
    ? from.origin + from.pathname
    : from.origin;
}

export function trackPageView() {
  if (!productionSite() || getAnalyticsChoice() !== "granted") return;
  const pageLocation = location.origin + location.pathname;
  if (pageLocation === lastPage) return;
  const page = {
    page_location: pageLocation,
    page_referrer: referrer(),
    page_title: document.title,
  };
  if (!tagStarted) {
    tagStarted = true;
    applyAnalyticsChoice();
    gtag("consent", "default", {
      analytics_storage: "denied",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
    gtag("consent", "update", { analytics_storage: "granted" });
    gtag("js", new Date());
    gtag("config", measurementId, {
      ...page,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      cookie_domain: location.hostname,
    });
    const tag = document.createElement("script");
    tag.async = true;
    tag.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
    document.head.append(tag);
  } else {
    gtag("set", page);
    gtag("event", "page_view", { ...page, send_to: measurementId });
  }
  lastPage = pageLocation;
}
