import { expect, test, type Page } from "./helpers/test";

/**
 * Lot finitions (cahier V3, jalon 6). Captures dans test-results/lot5.
 */
const shot = (name: string) => ({ path: `test-results/lot5/${name}.png` });

async function useTheme(page: Page, mode: "light" | "dark", palette: "1002pattes" | "classic") {
  await page.addInitScript(([themeMode, themePalette]) => {
    localStorage.setItem("1002pattes-dashboard-theme-v2", JSON.stringify({ mode: themeMode, palette: themePalette }));
  }, [mode, palette] as const);
}

/** Couleur du voile : la couche plein écran derrière la fenêtre ouverte. */
async function veilColor(page: Page): Promise<{ r: number; g: number; b: number }> {
  return page.getByRole("dialog").first().evaluate((dialog) => {
    let element: HTMLElement | null = dialog as HTMLElement;
    while (element && !(getComputedStyle(element).position === "fixed" && element.getBoundingClientRect().width >= window.innerWidth - 1)) element = element.parentElement;
    const probe = document.createElement("canvas").getContext("2d")!;
    probe.fillStyle = element ? getComputedStyle(element).backgroundColor : "transparent";
    probe.fillRect(0, 0, 1, 1);
    const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
    return { r, g, b };
  });
}

for (const palette of ["1002pattes", "classic"] as const) {
  for (const mode of ["light", "dark"] as const) {
    test(`A32 — voile sombre et neutre (${palette}, ${mode})`, async ({ page }) => {
      await useTheme(page, mode, palette);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
      await expect(page.locator("[data-dashboard-theme]").first()).toHaveAttribute("data-theme", mode);
      await page.getByRole("button", { name: "Nouveau rendez-vous" }).first().click();
      await expect(page.getByRole("dialog").first()).toBeVisible();
      const { r, g, b } = await veilColor(page);
      // Le voile assombrit : jamais une couleur claire, quel que soit le thème.
      expect(Math.max(r, g, b), `voile ${r},${g},${b}`).toBeLessThan(40);
      await page.waitForTimeout(300);
      await page.screenshot(shot(`a32-voile-${palette}-${mode}`));
    });
  }
}
