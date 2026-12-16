import { useEffect, useState } from "react";
import { Bell, BellOff } from "lucide-react";
import { Button } from "@/components/ui/button";

const endpoint =
  "https://pnd-vesti-editor.almostlogical-stefan.workers.dev/notifications";
const scope = "/vesti";
const blocked =
  "Обавештења су блокирана. Дозволи их у подешавањима прегледача.";
const unavailable = "Обавештења нису доступна у овом прегледачу.";
const failure = "Измена обавештења није успела. Покушај поново.";

async function sync(
  subscription: PushSubscription,
  topics: string[],
  signal?: AbortSignal,
) {
  const response = await fetch(endpoint, {
    method: "POST",
    body: JSON.stringify({ subscription, topics }),
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(10000)])
      : AbortSignal.timeout(10000),
  });
  if (!response.ok) throw Error();
}

export function TopicAlerts({
  following,
  visible,
}: {
  following: string[];
  visible: boolean;
}) {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [retry, setRetry] = useState(0);
  const supported =
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window;
  const denied = supported && Notification.permission === "denied";
  // Reconcile an existing subscription without ever requesting permission on load.
  useEffect(() => {
    if (!supported || Notification.permission !== "granted") return;
    let cancelled = false;
    const controller = new AbortController();
    async function reconcile() {
      const reg = await navigator.serviceWorker.getRegistration(scope);
      const sub = await reg?.pushManager.getSubscription();
      if (cancelled || !sub) return;
      setEnabled(true);
      setBusy(true);
      setMessage("");
      if (!following.length) {
        await disable(sub);
      } else await sync(sub, following, controller.signal);
    }
    reconcile()
      .catch(() => {
        if (!cancelled) setMessage(failure);
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [following, supported, retry]);

  async function disable(sub: PushSubscription) {
    await sub.unsubscribe();
    setEnabled(false);
    // Expired endpoints are also removed on the next delivery.
    await sync(sub, []).catch(() => {});
  }
  async function toggle() {
    setBusy(true);
    setMessage("");
    try {
      if (enabled) {
        const reg = await navigator.serviceWorker.getRegistration(scope);
        const sub = await reg?.pushManager.getSubscription();
        if (sub) await disable(sub);
        setEnabled(false);
        return;
      }
      if (location.hostname !== "pravonadlanu.com") {
        setMessage("Обавештења су доступна на сајту pravonadlanu.com.");
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setMessage(
          permission === "denied" ? blocked : "Обавештења нису укључена.",
        );
        return;
      }
      const response = await fetch(endpoint, {
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw Error();
      const key = await response.text();
      await navigator.serviceWorker.register("/vesti-sw.js", { scope });
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: key,
      });
      try {
        await sync(sub, following);
      } catch (error) {
        await sub.unsubscribe();
        throw error;
      }
      setEnabled(true);
    } catch {
      setMessage(failure);
    } finally {
      setBusy(false);
    }
  }

  async function testNotification() {
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setMessage(
          permission === "denied" ? blocked : "Обавештења нису укључена.",
        );
        return;
      }
      const row = document.querySelector<HTMLElement>(".timeline-event");
      if (!row) throw Error();
      await navigator.serviceWorker.register("/vesti-sw.js", { scope });
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification("Право на длану · Пробно обавештење", {
        body: row.querySelector("h4")?.textContent ?? "",
        icon: "/favicon.png",
        tag: "vesti-test",
        data: row.id,
      });
      setMessage("Пробно обавештење је послато.");
    } catch {
      setMessage("Прегледач није успео да прикаже обавештење.");
    } finally {
      setBusy(false);
    }
  }

  if (
    process.env.NODE_ENV === "development" &&
    location.hostname === "127.0.0.1" &&
    new URLSearchParams(location.search).has("proba")
  ) {
    return (
      <div className="news-alerts">
        {supported && !denied && (
          <Button disabled={busy} onClick={testNotification}>
            <Bell />
            Пробно обавештење
          </Button>
        )}
        <small role="status">
          {!supported
            ? unavailable
            : denied
              ? blocked
              : message || "Једнократна проба на овом уређају. Без претплате."}
        </small>
      </div>
    );
  }

  if (!visible && !(message === failure && enabled)) return null;
  if (!supported || denied)
    return (
      <small role="status">
        {denied
          ? blocked
          : /iPad|iPhone/.test(navigator.userAgent)
            ? "За обавештења додај сајт на почетни екран и отвори га одатле."
            : unavailable}
      </small>
    );
  return (
    <div className="news-alerts">
      <small role="status">
        {message ||
          (enabled
            ? "Обавештења за теме које пратиш су укључена на овом уређају."
            : "Желиш обавештења на овом уређају за све теме које пратиш?")}
      </small>
      {message === failure && enabled && (
        <Button size="sm" onClick={() => setRetry(retry + 1)} disabled={busy}>
          Покушај поново
        </Button>
      )}
      <Button
        size="sm"
        variant={enabled ? "outline" : "default"}
        disabled={busy}
        onClick={toggle}
      >
        {enabled ? <BellOff /> : <Bell />}
        {enabled ? "Искључи обавештења" : "Укључи обавештења"}
      </Button>
    </div>
  );
}
