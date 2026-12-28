"use client";

import { Row } from "@/components/bench/fields";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TYPEFACES, typeface } from "@/remotion/typefaces";
import { TYPEFACE_IDS, type TypefaceId } from "@/types/timeline";

/** A typeface's name in its own letters. The file is fetched when the list is first opened. */
const Sample = ({ id }: { id: TypefaceId }) => <span style={{ ...typeface(id, 600), fontSize: "0.95rem", lineHeight: 1.1 }}>{TYPEFACES[id].name}</span>;

/** Picks a typeface, or one of the look's own fonts by the names given in `own`. */
export function FontRow<T extends string>({ label, value, own, onChange }: { label: string; value: TypefaceId | T; own: { value: T; label: string }[]; onChange: (value: TypefaceId | T) => void }) {
  return (
    <Row label={label}>
      <Select value={value} onValueChange={(next) => onChange(next as TypefaceId | T)}>
        <SelectTrigger aria-label={label} className="w-full min-w-0"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectLabel>From the look</SelectLabel>
            {own.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
          </SelectGroup>
          <SelectGroup>
            <SelectLabel>Typefaces</SelectLabel>
            {TYPEFACE_IDS.map((id) => <SelectItem key={id} value={id}><Sample id={id} /></SelectItem>)}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Row>
  );
}

const LOOK = [{ value: "look" as const, label: "The look\u2019s fonts" }];
export const TypefaceRow = ({ label = "Font", value, onChange }: { label?: string; value: TypefaceId | undefined; onChange: (value: TypefaceId | undefined) => void }) => (
  <FontRow label={label} value={value ?? "look"} own={LOOK} onChange={(next) => onChange(next === "look" ? undefined : next)} />
);
