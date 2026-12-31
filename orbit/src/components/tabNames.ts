import type { Tab } from "../lib/commands";

export const TABS: readonly { id: Tab; label: string }[] = [
  { id: "overzicht", label: "Overzicht" },
  { id: "live", label: "Live" },
  { id: "nieuws", label: "Nieuws" },
  { id: "cijfers", label: "Cijfers" },
  { id: "analisten", label: "Analisten" },
  { id: "insiders", label: "Insiders en fondsen" },
  { id: "opties", label: "Opties" },
  { id: "short", label: "Short" },
  { id: "schuld", label: "Schuld" },
  { id: "jaarverslag", label: "Jaarverslag" },
  { id: "relaties", label: "Relaties" },
  { id: "waarom", label: "Waarom" },
  { id: "notities", label: "Notities" },
];
