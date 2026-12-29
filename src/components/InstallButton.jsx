"use client";
import { useEffect, useState } from "react";
import Icon from "./Icon";

// "Install app" button. Android/desktop Chrome: uses the browser's install
// prompt. iPhone Safari has no prompt, so it shows the Share → Add to Home
// Screen steps instead. Hidden once installed.
export default function InstallButton({ className = "" }) {
  const [prompt, setPrompt] = useState(null);
  const [ios, setIos] = useState(false);
  const [installed, setInstalled] = useState(true);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads browser-only state once after mount
    setInstalled(Boolean(standalone));
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    const onPrompt = (event) => {
      event.preventDefault();
      setPrompt(event);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed || (!prompt && !ios)) return null;

  return (
    <div className={className}>
      <button
        type="button"
        className="btn-secondary w-full"
        onClick={async () => {
          if (prompt) {
            prompt.prompt();
            await prompt.userChoice;
            setPrompt(null);
          } else setHelp((v) => !v);
        }}
      >
        <Icon name="install" /> Install app on this phone
      </button>
      {help && (
        <p className="mt-2 rounded-md bg-blue-50 p-3 text-sm text-blue-900">
          In Safari, tap <b>Share</b> (the square with an arrow), then <b>Add to Home Screen</b>.
        </p>
      )}
    </div>
  );
}
