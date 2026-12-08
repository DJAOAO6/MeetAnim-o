/**
 * Bloque le défilement de la page derrière une fenêtre, un panneau ou la
 * recherche, sans la faire bouger.
 *
 * Remarque de Loïc (2026-12-08) : sous Windows, `overflow: hidden` retirait
 * la barre de défilement, la page s'élargissait d'autant puis se resserrait
 * à la fermeture. On compense donc la largeur de la barre par une marge à
 * droite, le temps du blocage. (`scrollbar-gutter: stable` a été essayé :
 * le voile des fenêtres ne couvrait plus la bande réservée.)
 *
 * Les blocages s'empilent (une confirmation par-dessus une fenêtre) : la page
 * n'est rendue qu'au dernier déblocage, dans son état d'origine.
 */
let locks = 0;
let saved: { overflow: string; paddingRight: string } | null = null;

export function lockPageScroll(): () => void {
  const body = document.body;
  if (locks === 0) {
    const scrollbar = window.innerWidth - document.documentElement.clientWidth;
    saved = { overflow: body.style.overflow, paddingRight: body.style.paddingRight };
    if (scrollbar > 0) {
      const current = Number.parseFloat(window.getComputedStyle(body).paddingRight) || 0;
      body.style.paddingRight = `${current + scrollbar}px`;
    }
    body.style.overflow = "hidden";
  }
  locks += 1;

  let released = false;
  return () => {
    if (released) return;
    released = true;
    locks -= 1;
    if (locks === 0 && saved) {
      body.style.overflow = saved.overflow;
      body.style.paddingRight = saved.paddingRight;
      saved = null;
    }
  };
}
