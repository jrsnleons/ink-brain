// Tiny pub/sub so the text view can ask the note's knowledge hook to accept or dismiss a link suggestion
// (the hook owns saving and reloading; the note editor does not need to pass handlers down).
export type LinkAction = { type: "accept" | "dismiss"; blockId: string; title: string };
type Listener = (a: LinkAction) => void;
const listeners = new Set<Listener>();

export const linkBus = {
  emit(a: LinkAction) {
    listeners.forEach((l) => l(a));
  },
  on(l: Listener): () => void {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
};
