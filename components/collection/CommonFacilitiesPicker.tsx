'use client';
import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/form';
import { COMMON_FACILITY_DEFAULTS } from '@/lib/constants';

export function CommonFacilitiesPicker({
  selected,
  onChange,
}: {
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const [showOther, setShowOther] = useState(false);
  const [customName, setCustomName] = useState('');

  const defaultSet = new Set<string>(COMMON_FACILITY_DEFAULTS);
  const customFacilities = selected.filter((item) => !defaultSet.has(item));

  function toggleDefault(name: string) {
    if (selected.includes(name)) {
      onChange(selected.filter((x) => x !== name));
    } else {
      onChange([...selected, name]);
    }
  }

  function addCustom() {
    const clean = customName.trim();
    if (!clean) return;
    if (!selected.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      onChange([...selected, clean]);
    }
    setCustomName('');
  }

  function removeFacility(name: string) {
    onChange(selected.filter((x) => x !== name));
  }

  return (
    <section className="space-y-3 rounded-xl border border-neutral-200 bg-white p-4 sm:p-5" aria-labelledby="common-facilities-heading">
      <div>
        <h2 id="common-facilities-heading" className="text-lg font-bold text-neutral-900">
          Common Facilities
        </h2>
        <p className="text-sm text-neutral-600">
          Select facilities shared across this whole PG building. Room-specific facilities will be added separately for each room.
        </p>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        {COMMON_FACILITY_DEFAULTS.map((facility) => {
          const checked = selected.includes(facility);
          return (
            <label
              key={facility}
              className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-2.5 text-base font-medium transition-colors ${
                checked ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-50'
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggleDefault(facility)}
                className="size-5 accent-brand-600"
              />
              <span>{facility}</span>
            </label>
          );
        })}

        <label
          className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-2.5 text-base font-medium transition-colors ${
            showOther || customFacilities.length > 0
              ? 'border-brand-600 bg-brand-50 text-brand-800'
              : 'border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-50'
          }`}
        >
          <input
            type="checkbox"
            checked={showOther}
            onChange={(e) => setShowOther(e.target.checked)}
            className="size-5 accent-brand-600"
          />
          <span>Other</span>
        </label>
      </div>

      {showOther && (
        <div className="flex flex-col gap-2 rounded-lg border border-neutral-200 bg-neutral-50 p-3 sm:flex-row">
          <Input
            type="text"
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addCustom();
              }
            }}
            placeholder="Enter facility name (e.g. Geyser, CCTV, Power Backup)"
            aria-label="Enter facility name"
          />
          <Button type="button" variant="secondary" onClick={addCustom} className="shrink-0">
            <Plus className="size-4" aria-hidden />
            Add facility
          </Button>
        </div>
      )}

      {selected.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Selected facilities ({selected.length})
          </p>
          <div className="flex flex-wrap gap-2">
            {selected.map((item) => (
              <span
                key={item}
                className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-sm font-medium text-brand-800"
              >
                <span>{item}</span>
                <button
                  type="button"
                  onClick={() => removeFacility(item)}
                  aria-label={`Remove ${item}`}
                  className="rounded-full p-0.5 hover:bg-brand-100"
                >
                  <X className="size-3.5" />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
