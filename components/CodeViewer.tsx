"use client";

import { useMemo } from "react";
import { highlight } from "sugar-high";

export function CodeViewer({ code, lang, selected, onLine, marks }: { code: string; lang: "ts" | "json" | "md"; selected?: number; onLine?: (n: number) => void; marks?: Set<number> }) {
  const lines = useMemo(() => code.replace(/\n$/, "").split("\n").map((l) => (lang === "md" ? escape(l) : highlight(l))), [code, lang]);
  return (
    <div className="overflow-auto bg-code font-mono text-[12px] leading-[1.65]">
      <table className="w-full border-collapse">
        <tbody>
          {lines.map((html, i) => (
            <tr key={i} onClick={() => onLine?.(i)} className={`${onLine ? "cursor-pointer" : ""} ${selected === i ? "bg-accent-soft" : marks?.has(i) ? "bg-paper" : "hover:bg-paper"}`}>
              <td className="w-10 select-none pr-3 text-right align-top text-faint/80">{i + 1}</td>
              <td className="whitespace-pre pr-4" dangerouslySetInnerHTML={{ __html: html || " " }} />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function escape(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
