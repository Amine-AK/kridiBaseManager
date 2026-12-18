"use client";

import { Modal } from "./Modal";

/** One setting on the page: opens its own window (on top of the page, so closing it comes back here). */
export interface SettingItem {
  icon: string;
  label: string;
  /** One line under the label: what it is for. */
  hint: string;
  onOpen: () => void;
}

export interface SettingSection {
  title: string;
  items: SettingItem[];
}

/**
 * ⚙️ → «⚙️ الإعدادات»: every setting on one full-screen page, in sections. The
 * sections and items come from Dashboard.tsx, already filtered by what this
 * account may change; an empty section is not shown.
 */
export function SettingsPage({ sections, onClose }: { sections: SettingSection[]; onClose: () => void }) {
  const shown = sections.filter((s) => s.items.length);
  return (
    <Modal title="⚙️ الإعدادات" className="page" onClose={onClose}>
      {shown.length === 0 && <p className="empty">ما كاين حتى إعداد تقدر تبدلو بهاد الحساب.</p>}
      {shown.map((s) => (
        <section key={s.title} className="settings-section" aria-label={s.title}>
          <h2 className="section-title">{s.title}</h2>
          <ul className="settings-list">
            {s.items.map((it) => (
              <li key={it.label}>
                <button type="button" className="settings-item" onClick={it.onOpen}>
                  <span className="settings-icon" aria-hidden="true">
                    {it.icon}
                  </span>
                  <span className="settings-text">
                    <strong>{it.label}</strong>
                    <span className="muted small">{it.hint}</span>
                  </span>
                  <span className="settings-go" aria-hidden="true">
                    ‹
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Modal>
  );
}
