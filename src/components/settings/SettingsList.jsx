import { Link } from 'react-router-dom';

// Settings' grouped list parts (Apple HIG grouped list, docs/design-language.md):
// a section is a heading and one or more groups; a group is a hairline-bordered
// list of 44 pt rows with an optional small label above and a footer below.

export function SettingsSection({ id, title, children }) {
  return (
    <section className="st-section" data-section={id} aria-labelledby={`st-h-${id}`}>
      <h2 className="st-heading" id={`st-h-${id}`}>
        {title}
      </h2>
      {children}
    </section>
  );
}

export function SettingsGroup({ label, footer, children }) {
  return (
    <div className="st-group">
      {label && <p className="st-label">{label}</p>}
      <div className="st-list">{children}</div>
      {footer && <div className="st-footer">{footer}</div>}
    </div>
  );
}

function RowText({ title, detail }) {
  return (
    <span className="st-row-text">
      <span className="st-row-title">{title}</span>
      {detail && <span className="st-row-detail">{detail}</span>}
    </span>
  );
}

const Chevron = () => (
  <span className="st-chevron" aria-hidden="true">
    {'\u{203A}'}
  </span>
);

// A row that opens another screen.
export function LinkRow({ to, title, detail, value }) {
  return (
    <Link to={to} className="st-row st-row-tap">
      <RowText title={title} detail={detail} />
      {value && <span className="st-value">{value}</span>}
      <Chevron />
    </Link>
  );
}

// A row that does something here (opens a dialog, sends an email, signs out).
export function ButtonRow({ title, detail, onClick, disabled, destructive = false, chevron = false }) {
  return (
    <button
      type="button"
      className={`st-row st-row-tap${destructive ? ' st-row-destructive' : ''}`}
      onClick={onClick}
      disabled={disabled}
    >
      <RowText title={title} detail={detail} />
      {chevron && <Chevron />}
    </button>
  );
}

// A row that only shows something: a label and its value.
export function ValueRow({ title, value, detail }) {
  return (
    <div className="st-row">
      <RowText title={title} detail={detail} />
      {value != null && <span className="st-value">{value}</span>}
    </div>
  );
}

// An on/off row. The whole row is the tap target.
export function SwitchRow({ title, detail, checked, onChange, disabled }) {
  return (
    <label className="st-row st-row-tap st-switch-row">
      <RowText title={title} detail={detail} />
      <input
        type="checkbox"
        role="switch"
        className="st-switch-input"
        checked={!!checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="st-switch" aria-hidden="true" />
    </label>
  );
}

// Free-form content (a text box, chips, a segmented control) inside a group.
export function BlockRow({ children }) {
  return <div className="st-row st-row-block">{children}</div>;
}
