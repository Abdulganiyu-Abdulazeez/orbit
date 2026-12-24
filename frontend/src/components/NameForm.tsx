import React, { useState } from 'react';

interface NameFormProps {
  initial: string;
  /** Resolves to whether it worked; the form stays open when it did not. */
  onSave: (name: string) => Promise<boolean>;
  onCancel: () => void;
  onDone?: () => void;
  cancelLabel?: string;
  tone?: 'dark' | 'light';
}

/** One field for naming a saved place, with Save and Cancel. */
export const NameForm: React.FC<NameFormProps> = ({
  initial,
  onSave,
  onCancel,
  onDone = onCancel,
  cancelLabel = 'Cancel',
  tone = 'dark',
}) => {
  const [name, setName] = useState(initial);
  const [saving, setSaving] = useState(false);
  const light = tone === 'light';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const ok = await onSave(name.trim());
    setSaving(false);
    if (ok) onDone();
  };

  return (
    <form
      onSubmit={(e) => void submit(e)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onCancel();
      }}
    >
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        onFocus={(e) => e.target.select()}
        autoFocus
        maxLength={100}
        required
        aria-label="Your name for this place"
        className={`w-full h-10 rounded-xl px-3 text-sm ${
          light
            ? 'bg-black/[0.06] border border-black/15 outline-none focus:border-black/60'
            : 'glass-input'
        }`}
      />
      <div className="flex gap-2 mt-2.5">
        <button
          type="submit"
          disabled={saving || !name.trim()}
          className={`flex-1 h-9 rounded-full text-xs font-medium disabled:opacity-40 ${
            light ? 'bg-[#141816] text-white' : 'bg-white text-black'
          }`}
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className={`flex-1 h-9 rounded-full text-xs font-medium ${
            light ? 'bg-black/[0.07] hover:bg-black/[0.12]' : 'bg-white/10 hover:bg-white/20'
          }`}
        >
          {cancelLabel}
        </button>
      </div>
    </form>
  );
};
