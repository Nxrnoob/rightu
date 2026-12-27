// What only a Mac needs: an icon in the menu bar, and leave to use the microphone.
import { join } from "node:path";
import { nativeImage, shell, systemPreferences, Tray, type Menu } from "electron";

export type MicAccess = "asking" | "allowed" | "blocked";

/** Rightu is not in the Dock, so without this a hidden or lost widget could not be found again. */
export function menuBarIcon(menu: () => Menu): Tray {
  // The name ends in Template, so macOS colours it to fit the menu bar.
  const tray = new Tray(nativeImage.createFromPath(join(__dirname, "trayTemplate.png")));
  tray.setToolTip("Rightu");
  const open = () => tray.popUpContextMenu(menu());
  tray.on("click", open);
  tray.on("right-click", open);
  return tray;
}

/** Without leave a Mac gives silence and no error. It asks once, and after that it is a switch in System Settings. */
export function watchMicrophone(changed: (access: MicAccess) => void): () => void {
  let timer: NodeJS.Timeout | undefined;
  let stopped = false;
  void systemPreferences
    .askForMediaAccess("microphone")
    .catch(() => false)
    .then((allowed) => {
      if (stopped) return;
      let access: MicAccess = allowed ? "allowed" : "blocked";
      changed(access);
      // Nothing tells an app that the switch was moved.
      timer = setInterval(() => {
        const now: MicAccess = systemPreferences.getMediaAccessStatus("microphone") === "granted" ? "allowed" : "blocked";
        if (now !== access) changed((access = now));
      }, 2000);
    });
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}

export const openMicSettings = () => void shell.openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone").catch(() => {});
