import type { keys as tr } from "../tr/keys";

export const keys: typeof tr = {
  palette: {
    title: "Command palette",
    input: "Search documents or type a command",
    footer: "↑ ↓ move · ↵ choose · Esc close",
    empty: "No results.",
    groups: {
      documents: "Documents",
      filter: "Filter",
      period: "Invoice period",
      screen: "Go to screen",
      command: "Command",
    },
    switchLang: "Türkçeye geç",
  },
  help: {
    title: "Keyboard shortcuts",
    anywhere: "Anywhere",
    list: "List",
    doc: "Selected document",
    palette: "Command palette: search, go to a screen, act",
    help: "This help",
    escape: "Close the open layer or row; back to the list",
    move: "Change the selection (j / k also work); the right pane updates in place",
    enter: "Move into the selected document",
    rowMove: "Move between rows (j / k also work); no row opens",
    rowEnter: "Open or close the row",
    period: "Next invoice period",
    upload: "Upload a document",
    nextJob: "Open the next job",
    edit: "Jump to the first failing field",
    save: "Save and run the gate",
    submit: "Submit: opens the confirmation",
    discard: "Discard: opens the confirmation",
    note: "Single-key shortcuts are off while typing. Submit and Discard never complete on one key; the confirmation always opens.",
  },
};
