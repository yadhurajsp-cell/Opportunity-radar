"use client";
// Type-ahead search over the app's own city list (no outside service). Keyboard: ↑/↓ to move, Enter to pick, Esc to close.
import { useEffect, useId, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import { Input } from "@/components/ui/form";
import { cn } from "@/lib/utils";

type Option = { id: number; label: string; detail: string };

export function CitySearch({ id, name, resetKey }: { id: string; name: string; resetKey?: unknown }) {
  const listId = useId();
  const [text, setText] = useState("");
  const [options, setOptions] = useState<Option[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [picked, setPicked] = useState<Option | null>(null);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  // Cleared after a successful add.
  useEffect(() => {
    setText("");
    setPicked(null);
    setOptions([]);
  }, [resetKey]);

  useEffect(() => {
    if (picked && text === picked.label) return;
    setPicked(null);
    if (text.trim().length < 2) {
      setOptions([]);
      return;
    }
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/places?q=${encodeURIComponent(text.trim())}`, { signal: ctl.signal });
        if (!res.ok) throw new Error();
        const body = (await res.json()) as { places: Option[] };
        setOptions(body.places);
        setActive(0);
        setOpen(true);
        setError(null);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError("Couldn't search right now. Try again.");
      }
    }, 200);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [text, picked]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  function pick(o: Option) {
    setPicked(o);
    setText(o.label);
    setOpen(false);
  }

  return (
    <div ref={box} className="relative">
      <Input
        id={id}
        role="combobox"
        aria-expanded={open && options.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        placeholder="Start typing a city, e.g. Pune"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onFocus={() => options.length && setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActive((a) => Math.min(a + 1, options.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && open && options[active]) {
            e.preventDefault();
            pick(options[active]!);
          } else if (e.key === "Escape") setOpen(false);
        }}
      />
      <input type="hidden" name={name} value={picked?.id ?? ""} />
      {open && text.trim().length >= 2 ? (
        <ul
          id={listId}
          role="listbox"
          className="funky-card absolute left-0 right-0 top-full z-20 mt-1 max-h-72 overflow-auto rounded-md bg-surface-container-lowest py-1"
        >
          {options.length ? (
            options.map((o, i) => (
              <li
                key={o.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(o);
                }}
                onMouseEnter={() => setActive(i)}
                className={cn("flex cursor-pointer items-start gap-2 px-3 py-2", i === active && "bg-secondary-container")}
              >
                <MapPin className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="flex flex-col">
                  <span className="text-body-md font-medium">{o.label}</span>
                  <span className="text-body-sm text-on-surface-variant">{o.detail}</span>
                </span>
              </li>
            ))
          ) : (
            <li className="px-3 py-2 text-body-sm text-on-surface-variant">No city by that name. Try a nearby larger town.</li>
          )}
        </ul>
      ) : null}
      {error ? <p className="mt-1 text-body-sm text-error">{error}</p> : null}
    </div>
  );
}
