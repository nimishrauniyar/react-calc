import type { ComponentType } from "react";
import {
  ArrowRight, Braces, Clock, CloudUpload, FileDown, Globe, House, Link, Lock, Pencil, Play, Plus,
  RefreshCw, Repeat, Search, Shield, ShieldCheck, SquareCheck, SquareStop, Eye, EyeOff,
} from "runeicons-react";

type Glyph = ComponentType<{ size?: number }>;

/** One glyph per meaning. tests/icons.test.ts fails if two roles share a glyph. */
export const ICONS = {
  home: House,
  create: Plus,
  readOnly: ShieldCheck,
  guardrails: Shield,
  docsUrl: Globe,
  upload: CloudUpload,
  discover: Search,
  next: ArrowRight,
  elapsed: Clock,
  stop: SquareStop,
  regenerate: RefreshCw,
  replay: Repeat,
  run: Play,
  download: FileDown,
  editJson: Braces,
  editMapping: Pencil,
  reveal: Eye,
  conceal: EyeOff,
  secret: Lock,
  approve: SquareCheck,
  source: Link,
} satisfies Record<string, Glyph>;

export type IconRole = keyof typeof ICONS;

export function I({ role, size = 16, className = "" }: { role: IconRole; size?: number; className?: string }) {
  const Glyph = ICONS[role];
  return (
    <span aria-hidden className={`inline-flex shrink-0 items-center justify-center ${className}`}>
      <Glyph size={size} />
    </span>
  );
}
