// The phone drawer and the Devices dialog's focus rules (design 4.5, 4.13). Pure, so it is
// unit-tested; App applies them with React's `inert` prop.

/** The page's one breakpoint: the same literal as layout.css (a test pins them together). */
export const NARROW_QUERY = '(max-width: 45em)';

/**
 * On a phone the list is a drawer: closed, it is inert (Tab, VoiceOver swipes and Switch Control
 * never land in it); open, the page behind is inert under a scrim. On a wide window the list is
 * always there and nothing is inert.
 */
export function drawerState({ narrow, open }: { narrow: boolean; open: boolean }) {
  return {
    sidebarInert: narrow && !open,
    mainInert: narrow && open,
    showScrim: narrow && open,
  };
}

export const closesOnKey = (key: string) => key === 'Escape';

/**
 * Where focus goes when the Devices dialog closes: the button that opened it, or on a phone
 * the menu button, because opening the dialog closed the drawer that held that button.
 */
export function devicesReturnTarget(narrow: boolean): 'devices' | 'menu' {
  return narrow ? 'menu' : 'devices';
}
