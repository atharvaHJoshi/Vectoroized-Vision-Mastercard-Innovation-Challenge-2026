/**
 * SovereignGuard — Modern Design System Components
 * Replaces and extends UI.jsx with polished, accessible, interactive primitives.
 * All components use design tokens from tokens.css
 */
import React, { useState, useEffect, useRef, useCallback, useMemo, Fragment, useContext, createContext } from "react";
import { createPortal } from "react-dom";

/* ==========================================================================
   UTILITIES
   ========================================================================== */

function cls(...args) {
  return args.filter(Boolean).join(" ");
}

function useClickOutside(ref, handler, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    function listener(e) {
      if (!ref.current || ref.current.contains(e.target)) return;
      handler(e);
    }
    document.addEventListener("mousedown", listener);
    document.addEventListener("touchstart", listener);
    return () => {
      document.removeEventListener("mousedown", listener);
      document.removeEventListener("touchstart", listener);
    };
  }, [ref, handler, enabled]);
}

function useKeyDown(key, handler, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    function listener(e) {
      if (e.key === key) handler(e);
    }
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, [key, handler, enabled]);
}

function useId(prefix = "sg") {
  const idRef = useRef(null);
  if (!idRef.current) idRef.current = `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
  return idRef.current;
}

/* ==========================================================================
   BUTTON — Polished with loading, icons, keyboard shortcuts
   ========================================================================== */

export function Button({
  children,
  variant = "secondary",
  size = "md",
  loading = false,
  disabled = false,
  leftIcon,
  rightIcon,
  fullWidth = false,
  onClick,
  className = "",
  "aria-label": ariaLabel,
  type = "button",
  ...props
}) {
  const [pressed, setPressed] = useState(false);

  const handleMouseDown = () => !disabled && !loading && setPressed(true);
  const handleMouseUp = () => setPressed(false);
  const handleMouseLeave = () => setPressed(false);

  const baseClass = "btn";
  const variantClass = {
    primary: "btn-primary",
    secondary: "",
    danger: "btn-danger",
    success: "btn-success",
    ghost: "btn-ghost",
    subtle: "btn-subtle",
    hero: "btn-xl",
  }[variant];

  const sizeClass = {
    sm: "",
    md: "",
    lg: "btn-lg",
    xl: "btn-xl",
    icon: "btn-icon",
    "icon-sm": "btn-icon-sm",
  }[size];

  const widthClass = fullWidth ? "btn-block" : "";
  const loadingClass = loading ? "btn-loading" : "";

  return (
    <button
      type={type}
      className={cls(baseClass, variantClass, sizeClass, widthClass, loadingClass, className)}
      disabled={disabled || loading}
      onClick={onClick}
      onMouseDown={handleMouseDown}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseLeave}
      aria-label={ariaLabel}
      aria-busy={loading}
      aria-disabled={disabled || loading}
      {...props}
    >
      {!loading && leftIcon && <span className="btn-icon-left" aria-hidden="true">{leftIcon}</span>}
      <span className="btn-text" style={{ opacity: loading ? 0 : 1 }}>{children}</span>
      {!loading && rightIcon && <span className="btn-icon-right" aria-hidden="true">{rightIcon}</span>}
    </button>
  );
}

/* ==========================================================================
   ICON BUTTON — For toolbars, dense UIs
   ========================================================================== */

export function IconButton({
  children,
  variant = "ghost",
  size = "md",
  disabled = false,
  onClick,
  className = "",
  "aria-label": ariaLabel,
  "aria-expanded": ariaExpanded,
  "aria-controls": ariaControls,
  ...props
}) {
  return (
    <Button
      variant={variant}
      size={size}
      disabled={disabled}
      onClick={onClick}
      className={cls("btn-icon", className)}
      aria-label={ariaLabel}
      aria-expanded={ariaExpanded}
      aria-controls={ariaControls}
      {...props}
    >
      {children}
    </Button>
  );
}

/* ==========================================================================
   INPUT / TEXTFIELD — Floating label, validation, helper
   ========================================================================== */

export function TextField({
  label,
  type = "text",
  value,
  onChange,
  onBlur,
  placeholder,
  disabled = false,
  required = false,
  error,
  helperText,
  leftIcon,
  rightIcon,
  className = "",
  id: providedId,
  "aria-describedby": ariaDescribedBy,
  ...props
}) {
  const id = useId("tf");
  const inputId = providedId || id;
  const errorId = `${inputId}-error`;
  const helperId = `${inputId}-helper`;
  const hasError = Boolean(error);
  const describedBy = [hasError && errorId, helperText && helperId, ariaDescribedBy].filter(Boolean).join(" ") || undefined;

  const floating = label && !placeholder;

  return (
    <div className={cls("field", floating && "field-floating", className)}>
      {floating ? (
        <>
          <input
            id={inputId}
            type={type}
            value={value}
            onChange={onChange}
            onBlur={onBlur}
            disabled={disabled}
            required={required}
            aria-invalid={hasError}
            aria-describedby={describedBy}
            placeholder=" "
            className={cls(hasError && "error")}
            {...props}
          />
          <label htmlFor={inputId}>{label}</label>
        </>
      ) : (
        <>
          {label && <label htmlFor={inputId}>{label}{required && <span className="required" aria-hidden="true">*</span>}</label>}
          <input
            id={inputId}
            type={type}
            value={value}
            onChange={onChange}
            onBlur={onBlur}
            disabled={disabled}
            required={required}
            placeholder={placeholder}
            aria-invalid={hasError}
            aria-describedby={describedBy}
            className={cls(hasError && "error")}
            {...props}
          />
        </>
      )}
      {leftIcon && <span className="field-icon-left" aria-hidden="true">{leftIcon}</span>}
      {rightIcon && <span className="field-icon-right" aria-hidden="true">{rightIcon}</span>}
      {hasError && <p id={errorId} className="field-error" role="alert">{error}</p>}
      {helperText && !hasError && <p id={helperId} className="field-hint">{helperText}</p>}
    </div>
  );
}

/* ==========================================================================
   SELECT — Styled select with search support
   ========================================================================== */

export function Select({
  label,
  value,
  onChange,
  onBlur,
  options = [],
  placeholder,
  disabled = false,
  required = false,
  error,
  helperText,
  searchable = false,
  className = "",
  id: providedId,
  "aria-describedby": ariaDescribedBy,
  ...props
}) {
  const id = useId("sel");
  const selectId = providedId || id;
  const errorId = `${selectId}-error`;
  const helperId = `${selectId}-helper`;
  const hasError = Boolean(error);
  const describedBy = [hasError && errorId, helperText && helperId, ariaDescribedBy].filter(Boolean).join(" ") || undefined;

  if (searchable) {
    return (
      <div className={cls("field", className)}>
        {label && <label htmlFor={selectId}>{label}{required && <span className="required" aria-hidden="true">*</span>}</label>}
        <select
          id={selectId}
          value={value}
          onChange={onChange}
          onBlur={onBlur}
          disabled={disabled}
          required={required}
          aria-invalid={hasError}
          aria-describedby={describedBy}
          className={cls(hasError && "error")}
          {...props}
        >
          {placeholder && <option value="" disabled>{placeholder}</option>}
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
        {hasError && <p id={errorId} className="field-error" role="alert">{error}</p>}
        {helperText && !hasError && <p id={helperId} className="field-hint">{helperText}</p>}
      </div>
    );
  }

  return (
    <div className={cls("field", className)}>
      {label && <label htmlFor={selectId}>{label}{required && <span className="required" aria-hidden="true">*</span>}</label>}
      <select
        id={selectId}
        value={value}
        onChange={onChange}
        onBlur={onBlur}
        disabled={disabled}
        required={required}
        aria-invalid={hasError}
        aria-describedby={describedBy}
        className={cls(hasError && "error")}
        {...props}
      >
        {placeholder && <option value="" disabled>{placeholder}</option>}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
      {hasError && <p id={errorId} className="field-error" role="alert">{error}</p>}
      {helperText && !hasError && <p id={helperId} className="field-hint">{helperText}</p>}
    </div>
  );
}

/* ==========================================================================
   CHECKBOX — Animated check
   ========================================================================== */

export function Checkbox({
  label,
  checked,
  onChange,
  disabled = false,
  indeterminate = false,
  className = "",
  id: providedId,
  "aria-describedby": ariaDescribedBy,
  ...props
}) {
  const id = useId("cb");
  const checkboxId = providedId || id;
  const describedBy = ariaDescribedBy;

  return (
    <label className={cls("field-checkbox", className)}>
      <input
        type="checkbox"
        id={checkboxId}
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        aria-describedby={describedBy}
        {...props}
      />
      <span className="checkmark" aria-hidden="true">
        {indeterminate && !checked && <span className="checkmark-indeterminate" />}
      </span>
      {label && <span>{label}</span>}
    </label>
  );
}

/* ==========================================================================
   RADIO — Animated radio
   ========================================================================== */

export function Radio({
  label,
  value,
  checked,
  onChange,
  disabled = false,
  className = "",
  id: providedId,
  name,
  "aria-describedby": ariaDescribedBy,
  ...props
}) {
  const id = useId("rd");
  const radioId = providedId || id;
  const describedBy = ariaDescribedBy;

  return (
    <label className={cls("field-radio", className)}>
      <input
        type="radio"
        id={radioId}
        name={name}
        value={value}
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        aria-describedby={describedBy}
        {...props}
      />
      <span className="radiomark" aria-hidden="true" />
      {label && <span>{label}</span>}
    </label>
  );
}

/* ==========================================================================
   TOGGLE SWITCH
   ========================================================================== */

export function Toggle({
  label,
  checked,
  onChange,
  disabled = false,
  className = "",
  id: providedId,
  "aria-describedby": ariaDescribedBy,
  ...props
}) {
  const id = useId("tg");
  const toggleId = providedId || id;
  const describedBy = ariaDescribedBy;

  return (
    <label className={cls("field-toggle", className)} style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", cursor: disabled ? "not-allowed" : "pointer" }}>
      <div className="toggle">
        <input
          type="checkbox"
          id={toggleId}
          checked={checked}
          onChange={onChange}
          disabled={disabled}
          aria-describedby={describedBy}
          {...props}
        />
        <span className="track" aria-hidden="true" />
        <span className="thumb" aria-hidden="true" />
      </div>
      {label && <span style={{ font: "var(--type-body-sm)" }}>{label}</span>}
    </label>
  );
}

/* ==========================================================================
   METRIC CARD — KPI with trend, sparkline, target
   ========================================================================== */

export function MetricCard({
  label,
  value,
  sub,
  trend,
  trendLabel,
  tone,
  big = false,
  sparkline,
  target,
  onClick,
  className = "",
  ...props
}) {
  const trendClass = trend === "up" ? "up" : trend === "down" ? "down" : "neutral";

  return (
    <div
      className={cls("metric", tone && `metric-${tone}`, big && "metric-big", onClick && "metric-clickable", className)}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); }} : undefined}
      {...props}
    >
      <div className="metric-label">{label}</div>
      <div className={cls("metric-value", big && "metric-value-lg")}>{value}</div>
      {sub && <div className="metric-sub">{sub}</div>}
      {(trend || sparkline) && (
        <div className={cls("metric-trend", trendClass)}>
          {sparkline && <span className="sparkline" aria-hidden="true">{sparkline}</span>}
          {trend && (
            <>
              <span className="trend-icon" aria-hidden="true">
                {trend === "up" ? "▲" : trend === "down" ? "▼" : "●"}
              </span>
              <span>{trendLabel || (trend === "up" ? "Improving" : trend === "down" ? "Declining" : "Stable")}</span>
            </>
          )}
        </div>
      )}
      {target !== undefined && (
        <div className="metric-target" style={{ marginTop: "var(--space-2)", font: "var(--type-caption)", color: "var(--color-text-muted)" }}>
          Target: {target}
        </div>
      )}
    </div>
  );
}

/* ==========================================================================
   SURFACE / CARD — Elevated containers
   ========================================================================== */

export function Surface({
  title,
  subtitle,
  children,
  actions,
  tone,
  elevation = "flat",
  compact = false,
  className = "",
  ...props
}) {
  const elevationClass = {
    flat: "surface-flat card-flat",
    raised: "surface-raised card-raised",
    overlay: "surface-overlay card-overlay",
  }[elevation];

  const toneClass = tone ? `surface-tone-${tone} card-tone-${tone}` : "";

  return (
    <section className={cls("surface card", elevationClass, toneClass, className)} {...props}>
      {(title || actions) && (
        <header className="surface-head card-head">
          <div>
            {title && <h2 style={{ font: "var(--type-h3)" }}>{title}</h2>}
            {subtitle && <p className="surface-sub card-sub">{subtitle}</p>}
          </div>
          {actions && <div className="surface-actions card-actions">{actions}</div>}
        </header>
      )}
      <div className={cls(compact ? "surface-body-compact card-body-compact" : "surface-body card-body")}>
        {children}
      </div>
    </section>
  );
}

export const Card = Surface;

/* ==========================================================================
   HERO SURFACE — For primary landing areas
   ========================================================================== */

export function HeroSurface({ title, subtitle, children, actions, className = "", ...props }) {
  return (
    <section className={cls("hero-surface", className)} {...props}>
      <div style={{ position: "relative", zIndex: 1 }}>
        {title && <h1>{title}</h1>}
        {subtitle && <p className="hero-sub">{subtitle}</p>}
        {children}
        {actions && <div className="surface-actions card-actions" style={{ marginTop: "var(--space-4)" }}>{actions}</div>}
      </div>
    </section>
  );
}

/* ==========================================================================
   DATA TABLE — Sortable, filterable, paginated, responsive
   ========================================================================== */

export function DataTable({
  columns = [],
  rows = [],
  rowKey,
  empty = "No data",
  sortable = true,
  filterable = false,
  pagination = false,
  pageSize = 10,
  onRowClick,
  onSort,
  onFilter,
  className = "",
  "aria-label": ariaLabel = "Data table",
  ...props
}) {
  const [sortConfig, setSortConfig] = useState({ key: null, direction: "asc" });
  const [filters, setFilters] = useState({});
  const [currentPage, setCurrentPage] = useState(1);

  const sortedRows = useMemo(() => {
    let result = [...rows];
    if (sortConfig.key && sortable) {
      result.sort((a, b) => {
        const aVal = a[sortConfig.key];
        const bVal = b[sortConfig.key];
        if (aVal === bVal) return 0;
        const direction = sortConfig.direction === "asc" ? 1 : -1;
        return aVal > bVal ? direction : -direction;
      });
    }
    return result;
  }, [rows, sortConfig, sortable]);

  const filteredRows = useMemo(() => {
    if (!filterable || Object.keys(filters).length === 0) return sortedRows;
    return sortedRows.filter(row =>
      Object.entries(filters).every(([key, value]) =>
        String(row[key] ?? "").toLowerCase().includes(value.toLowerCase())
      )
    );
  }, [sortedRows, filters, filterable]);

  const paginatedRows = useMemo(() => {
    if (!pagination) return filteredRows;
    const start = (currentPage - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, pagination, pageSize, currentPage]);

  const totalPages = Math.ceil(filteredRows.length / pageSize);

  const handleSort = (key) => {
    if (!sortable) return;
    setSortConfig(prev => ({
      key,
      direction: prev.key === key && prev.direction === "asc" ? "desc" : "asc"
    }));
    onSort?.({ key, direction: sortConfig.key === key && sortConfig.direction === "asc" ? "desc" : "asc" });
  };

  const handleFilter = (key, value) => {
    setFilters(prev => ({ ...prev, [key]: value }));
    setCurrentPage(1);
    onFilter?.({ [key]: value });
  };

  if (!rows.length) {
    return <div className="chart-empty" role="status">{empty}</div>;
  }

  return (
    <div className={cls("table-wrap", className)} role="region" aria-label={ariaLabel} tabIndex={0} {...props}>
      <table>
        <thead>
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                style={{ textAlign: col.align || "left", width: col.width }}
                className={cls(sortable && col.sortable !== false && "sortable", sortConfig.key === col.key && `sorted-${sortConfig.direction}`)}
                onClick={() => handleSort(col.key)}
                aria-sort={sortConfig.key === col.key ? (sortConfig.direction === "asc" ? "ascending" : "descending") : "none"}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                  {col.header}
                  {sortable && col.sortable !== false && (
                    <span className="sort-icon" aria-hidden="true">
                      {sortConfig.key === col.key ? (sortConfig.direction === "asc" ? "▲" : "▼") : "⇅"}
                    </span>
                  )}
                </div>
                {filterable && col.filterable !== false && (
                  <input
                    type="text"
                    placeholder="Filter..."
                    value={filters[col.key] || ""}
                    onChange={(e) => handleFilter(col.key, e.target.value)}
                    onClick={(e) => e.stopPropagation()}
                    style={{ marginTop: "var(--space-1)", width: "100%", fontSize: "var(--text-xs)", padding: "var(--space-1) var(--space-2)" }}
                    className="field-input"
                    aria-label={`Filter ${col.header}`}
                  />
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {paginatedRows.map((row, i) => (
            <tr
              key={rowKey ? rowKey(row, i) : i}
              style={row.__rowStyle}
              onClick={() => onRowClick?.(row)}
              className={cls(onRowClick && "clickable", row.selected && "selected")}
              tabIndex={onRowClick ? 0 : undefined}
              onKeyDown={onRowClick ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onRowClick(row); }} : undefined}
            >
              {columns.map((col) => (
                <td
                  key={col.key}
                  style={{ textAlign: col.align || "left", ...(col.cellStyle ? col.cellStyle(row) : {}) }}
                >
                  {col.render ? col.render(row, i) : String(row[col.key] ?? "—")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      {pagination && totalPages > 1 && (
        <div className="table-pagination" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: "var(--space-3)", padding: "0 var(--space-3)" }}>
          <div className="pagination-info" style={{ font: "var(--type-body-sm)", color: "var(--color-text-muted)" }}>
            Showing {Math.min((currentPage - 1) * pageSize + 1, filteredRows.length)}–{Math.min(currentPage * pageSize, filteredRows.length)} of {filteredRows.length}
          </div>
          <div className="pagination-controls" style={{ display: "flex", gap: "var(--space-2)" }}>
            <Button
              variant="ghost"
              size="sm"
              disabled={currentPage === 1}
              onClick={() => setCurrentPage(p => p - 1)}
              aria-label="Previous page"
            >
              ←
            </Button>
            <span style={{ display: "flex", alignItems: "center", font: "var(--type-body-sm)" }}>
              Page {currentPage} of {totalPages}
            </span>
            <Button
              variant="ghost"
              size="sm"
              disabled={currentPage === totalPages}
              onClick={() => setCurrentPage(p => p + 1)}
              aria-label="Next page"
            >
              →
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ==========================================================================
   TABLE (Legacy compatibility) — Wrapper around DataTable
   ========================================================================== */

export function Table({ columns, rows, empty = "No data", rowKey, ...props }) {
  return <DataTable columns={columns} rows={rows} empty={empty} rowKey={rowKey} {...props} />;
}

/* ==========================================================================
   BADGE / TAG
   ========================================================================== */

export function Badge({ children, className = "", tone, removable, onRemove, ...props }) {
  const toneClass = tone ? `tone-${tone}` : "";
  const removableClass = removable ? "tag-removable" : "";

  return (
    <span className={cls("badge tag", toneClass, removableClass, className)} {...props}>
      {children}
      {removable && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onRemove?.(); }}
          className="tag-remove"
          aria-label="Remove"
          style={{
            marginLeft: "var(--space-1)",
            padding: 0,
            background: "none",
            border: "none",
            color: "inherit",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            lineHeight: 1
          }}
        >
          ×
        </button>
      )}
    </span>
  );
}

export const Tag = Badge;

/* ==========================================================================
   PROGRESS LOG
   ========================================================================== */

export function ProgressLog({ lines, running, title = "Progress", className = "" }) {
  if (!lines?.length) return null;

  return (
    <div className={cls("log", className)}>
      <div className="log-head">
        {running && <span className="spinner" aria-hidden="true" />}
        {title}
      </div>
      <ol>
        {lines.map((l, i) => (
          <li key={i} style={{ animation: "fade-in var(--transition-standard) var(--ease-out)" }}>
            {l}
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ==========================================================================
   RUN BANNER
   ========================================================================== */

export function RunBanner({ run, onSimulate, busy }) {
  if (run?.run_id) {
    const s = run.summary || {};
    return (
      <div className="runbar">
        <div>
          <span className="runbar-k">Active run</span>
          <code>{run.run_id}</code>
        </div>
        <div className="runbar-stats">
          <span>{(s.n_transactions || 0).toLocaleString("en-US")} transactions</span>
          <span>{s.fraud_prevalence !== undefined ? `${(s.fraud_prevalence * 100).toFixed(2)}% fraud` : ""}</span>
          <span>{s.n_attack_scenarios || 0} attack scenarios</span>
        </div>
        <Button variant="ghost" onClick={onSimulate} disabled={busy}>
          {busy ? "Building…" : "New simulation"}
        </Button>
      </div>
    );
  }
  return (
    <div className="runbar runbar-empty">
      <div>
        <strong>No simulation loaded.</strong> Build a synthetic payment world to begin.
      </div>
      <Button variant="primary" onClick={onSimulate} disabled={busy}>
        {busy ? "Building…" : "Run simulation"}
      </Button>
    </div>
  );
}

/* ==========================================================================
   SKELETON — Component-specific shapes
   ========================================================================== */

export function Skeleton({ variant = "text", width, height, className = "", ...props }) {
  const variants = {
    text: { height: "1rem", width: width || "100%" },
    "text-short": { height: "1rem", width: width || "60%" },
    heading: { height: "1.5rem", width: width || "40%", borderRadius: "var(--radius-xs)" },
    avatar: { width: "40px", height: "40px", borderRadius: "50%" },
    button: { height: "36px", width: width || "120px", borderRadius: "var(--radius-sm)" },
    metric: { height: "2.5rem", width: width || "80%", borderRadius: "var(--radius-xs)" },
    card: { height: "200px", width: width || "100%", borderRadius: "var(--radius-lg)" },
    row: { height: "48px", width: width || "100%", borderRadius: "var(--radius-sm)" },
    chart: { height: height || "200px", width: width || "100%", borderRadius: "var(--radius)" },
  };

  const style = { ...variants[variant], ...(height && { height }), ...(width && { width }) };

  return (
    <div
      className={cls("skeleton", className)}
      style={style}
      aria-hidden="true"
      {...props}
    />
  );
}

export function SkeletonGroup({ children, className = "", ...props }) {
  return <div className={cls("skeleton-group", className)} {...props}>{children}</div>;
}

/* ==========================================================================
   ERROR NOTE
   ========================================================================== */

export function ErrorNote({ error, onRetry, className = "", ...props }) {
  return (
    <div className={cls("note note-error", className)} role="alert" {...props}>
      <strong>Something went wrong</strong>
      <p>{String(error?.message || error)}</p>
      {onRetry && <Button variant="ghost" size="sm" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

/* ==========================================================================
   EMPTY STATE
   ========================================================================== */

export function EmptyState({ title, body, action, icon, className = "", ...props }) {
  return (
    <div className={cls("note note-empty", className)} {...props}>
      {icon && <div className="empty-icon" style={{ marginBottom: "var(--space-4)", color: "var(--color-text-muted)" }}>{icon}</div>}
      <strong style={{ fontSize: "var(--text-lg)" }}>{title}</strong>
      {body && <p style={{ marginTop: "var(--space-2)", color: "var(--color-text-secondary)" }}>{body}</p>}
      {action && <div style={{ marginTop: "var(--space-4)" }}>{action}</div>}
    </div>
  );
}

/* ==========================================================================
   MODAL — Accessible dialog
   ========================================================================== */

export function Modal({
  isOpen,
  onClose,
  title,
  children,
  footer,
  size = "md",
  closeOnOverlayClick = true,
  closeOnEscape = true,
  className = "",
}) {
  const modalRef = useRef(null);
  const previousActiveRef = useRef(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useClickOutside(modalRef, onClose, closeOnOverlayClick && mounted);
  useKeyDown("Escape", onClose, closeOnEscape && mounted);

  useEffect(() => {
    if (isOpen && mounted) {
      previousActiveRef.current = document.activeElement;
      document.body.style.overflow = "hidden";
      modalRef.current?.focus();
    } else if (mounted) {
      document.body.style.overflow = "";
      previousActiveRef.current?.focus();
    }
    return () => { if (mounted) document.body.style.overflow = ""; };
  }, [isOpen, mounted]);

  if (!isOpen || !mounted) return null;

  const sizeClass = { sm: "modal-sm", md: "", lg: "modal-lg", xl: "modal-xl", full: "modal-full" }[size];

  return createPortal(
    <div className="modal-overlay" onClick={closeOnOverlayClick ? onClose : undefined} role="dialog" aria-modal="true" aria-labelledby={title ? "modal-title" : undefined}>
      <div
        ref={modalRef}
        className={cls("modal", sizeClass, className)}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        {(title || onClose) && (
          <header className="modal-header">
            {title && <h2 id="modal-title" className="modal-title">{title}</h2>}
            {onClose && <button className="modal-close" onClick={onClose} aria-label="Close">✕</button>}
          </header>
        )}
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-footer">{footer}</footer>}
      </div>
    </div>,
    document.body
  );
}

/* ==========================================================================
   DRAWER / SHEET — Mobile-friendly side panel (client-only)
   ========================================================================== */

export function Drawer({
  isOpen,
  onClose,
  title,
  children,
  footer,
  position = "right",
  size = "md",
  closeOnOverlayClick = true,
  closeOnEscape = true,
  className = "",
}) {
  const drawerRef = useRef(null);
  const previousActiveRef = useRef(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useClickOutside(drawerRef, onClose, closeOnOverlayClick && mounted);
  useKeyDown("Escape", onClose, closeOnEscape && mounted);

  useEffect(() => {
    if (isOpen && mounted) {
      previousActiveRef.current = document.activeElement;
      document.body.style.overflow = "hidden";
      drawerRef.current?.focus();
    } else if (mounted) {
      document.body.style.overflow = "";
      previousActiveRef.current?.focus();
    }
    return () => { if (mounted) document.body.style.overflow = ""; };
  }, [isOpen, mounted]);

  if (!isOpen || !mounted) return null;

  const sizeClass = { sm: "drawer-sm", md: "", lg: "drawer-lg", full: "drawer-full" }[size];
  const positionClass = position === "left" ? "drawer-left" : "";

  return createPortal(
    <Fragment>
      <div className="drawer-overlay" onClick={closeOnOverlayClick ? onClose : undefined} aria-hidden="true" />
      <aside
        ref={drawerRef}
        className={cls("drawer", sizeClass, positionClass, className)}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? "drawer-title" : undefined}
        onClick={(e) => e.stopPropagation()}
      >
        {(title || onClose) && (
          <header className="drawer-header">
            {title && <h2 id="drawer-title" className="drawer-title">{title}</h2>}
            {onClose && <button className="modal-close" onClick={onClose} aria-label="Close">✕</button>}
          </header>
        )}
        <div className="drawer-body">{children}</div>
        {footer && <footer className="drawer-footer">{footer}</footer>}
      </aside>
    </Fragment>,
    document.body
  );
}

/* ==========================================================================
   TOAST — Notification system (SSR-safe)
   ========================================================================== */

const isClient = typeof window !== "undefined";

const ToastContext = React.createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const toast = useCallback((options) => {
    if (!mounted) return null;
    const id = Date.now() + Math.random();
    const newToast = { id, ...options };
    setToasts(prev => [...prev, newToast]);
    if (options.duration !== 0) {
      setTimeout(() => dismiss(id), options.duration ?? 5000);
    }
    return id;
  }, [mounted]);

  const dismiss = useCallback((id) => {
    setToasts(prev => prev.map(t => t.id === id ? { ...t, exiting: true } : t));
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 200);
  }, []);

  const dismissAll = useCallback(() => {
    setToasts(prev => prev.map(t => ({ ...t, exiting: true })));
    setTimeout(() => setToasts([]), 200);
  }, []);

  return (
    <ToastContext.Provider value={{ toast, dismiss, dismissAll }}>
      {children}
      {mounted && (
        <div className="toast-container" aria-live="polite" aria-atomic="true">
          {toasts.map(t => (
            <Toast key={t.id} {...t} onDismiss={dismiss} />
          ))}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    // SSR fallback - return no-op functions
    return {
      toast: () => {},
      dismiss: () => {},
      dismissAll: () => {},
    };
  }
  return context;
}

function Toast({ id, type = "info", title, message, action, duration, onDismiss, className = "", exiting, ...props }) {
  const typeClass = { success: "toast-success", error: "toast-error", warning: "toast-warning", info: "toast-info" }[type];
  const icons = {
    success: <svg viewBox="0 0 20 20" fill="currentColor" width="20" height="20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"/></svg>,
    error: <svg viewBox="0 0 20 20" fill="currentColor" width="20" height="20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10 7.293 11.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 001.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd"/></svg>,
    warning: <svg viewBox="0 0 20 20" fill="currentColor" width="20" height="20"><path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd"/></svg>,
    info: <svg viewBox="0 0 20 20" fill="currentColor" width="20" height="20"><path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd"/></svg>,
  };

  return (
    <div className={cls("toast", typeClass, className, exiting && "exiting")} role="alert" {...props}>
      <span className="toast-icon" style={{ color: type === "success" ? "var(--color-success)" : type === "error" ? "var(--color-danger)" : type === "warning" ? "var(--color-warning)" : "var(--color-brand)" }}>
        {icons[type]}
      </span>
      <div className="toast-content">
        {title && <div className="toast-title">{title}</div>}
        {message && <div className="toast-message">{message}</div>}
      </div>
      <button className="toast-close" onClick={() => onDismiss(id)} aria-label="Dismiss">✕</button>
      {action && <Button variant="ghost" size="sm" onClick={action.onClick}>{action.label}</Button>}
    </div>
  );
}

/* ==========================================================================
   TOOLTIP — Hover/focus triggered
   ========================================================================== */

export function Tooltip({ content, children, position = "top", delay = 200, className = "" }) {
  const [visible, setVisible] = useState(false);
  const timeoutRef = useRef(null);
  const childRef = useRef(null);

  const show = () => {
    timeoutRef.current = setTimeout(() => setVisible(true), delay);
  };
  const hide = () => {
    clearTimeout(timeoutRef.current);
    setVisible(false);
  };

  const child = React.Children.only(children);
  const enhancedChild = React.cloneElement(child, {
    ref: childRef,
    onMouseEnter: show,
    onMouseLeave: hide,
    onFocus: show,
    onBlur: hide,
    "aria-describedby": visible ? `tooltip-${childRef.current?.id || "unknown"}` : undefined,
  });

  return (
    <>
      {enhancedChild}
      {visible && (
        <div
          id={`tooltip-${childRef.current?.id || "unknown"}`}
          className={cls("tooltip", `tooltip-${position}`, className)}
          role="tooltip"
          style={{ opacity: 1, visibility: "visible", transform: position === "top" ? "translateX(-50%) translateY(-4px)" : position === "bottom" ? "translateX(-50%) translateY(4px)" : position === "left" ? "translateY(-50%) translateX(-4px)" : "translateY(-50%) translateX(4px)" }}
        >
          {content}
        </div>
      )}
    </>
  );
}

/* ==========================================================================
   COMMAND PALETTE — ⌘K global search (client-only)
   ========================================================================== */

export function CommandPalette({
  isOpen,
  onClose,
  sections = [],
  onSearch,
  placeholder = "Search commands...",
  className = "",
}) {
  const inputRef = useRef(null);
  const [query, setQuery] = useState("");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isOpen && mounted) {
      inputRef.current?.focus();
      setQuery("");
    }
  }, [isOpen, mounted]);

  useKeyDown("Escape", onClose, isOpen && mounted);

  const filteredSections = useMemo(() => {
    if (!query) return sections;
    const q = query.toLowerCase();
    return sections.map(section => ({
      ...section,
      items: section.items.filter(item =>
        item.label.toLowerCase().includes(q) ||
        item.description?.toLowerCase().includes(q) ||
        item.shortcut?.toLowerCase().includes(q)
      )
    })).filter(s => s.items.length > 0);
  }, [sections, query]);

  if (!mounted) return null;

  return createPortal(
    isOpen ? (
      <Fragment>
        <div className="command-palette-overlay" onClick={onClose} />
        <div className={cls("command-palette", className)} role="dialog" aria-modal="true" aria-label="Command palette">
          <input
            ref={inputRef}
            type="text"
            className="command-palette-input"
            placeholder={placeholder}
            value={query}
            onChange={(e) => { setQuery(e.target.value); onSearch?.(e.target.value); }}
            autoComplete="off"
            spellCheck={false}
          />
          <div className="command-palette-sections">
            {filteredSections.map((section) => (
              <div key={section.name} className="command-palette-section">
                {section.name && <div className="command-palette-section-title">{section.name}</div>}
                {section.items.map((item) => (
                  <button
                    key={item.id}
                    className="command-palette-item"
                    onClick={() => { item.onSelect?.(); onClose?.(); }}
                    role="menuitem"
                  >
                    <span>{item.label}</span>
                    {item.shortcut && <span className="command-palette-item-shortcut">{item.shortcut}</span>}
                    {item.description && <span style={{ color: "var(--color-text-muted)", fontSize: "var(--text-xs)", marginLeft: "auto" }}>{item.description}</span>}
                  </button>
                ))}
              </div>
            ))}
            {filteredSections.length === 0 && (
              <div className="command-palette-section" style={{ textAlign: "center", color: "var(--color-text-muted)", padding: "var(--space-6)" }}>
                No commands found
              </div>
            )}
          </div>
        </div>
      </Fragment>
    ) : null,
    document.body
  );
}

/* ==========================================================================
   CONTEXT MENU — Right-click menus
   ========================================================================== */

export function ContextMenu({ items, children, className = "" }) {
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [visible, setVisible] = useState(false);
  const menuRef = useRef(null);

  useClickOutside(menuRef, () => setVisible(false));
  useKeyDown("Escape", () => setVisible(false), visible);

  const handleContextMenu = (e) => {
    e.preventDefault();
    setPosition({ x: e.clientX, y: e.clientY });
    setVisible(true);
  };

  const child = React.Children.only(children);
  const enhancedChild = React.cloneElement(child, { onContextMenu: handleContextMenu });

  return (
    <>
      {enhancedChild}
      {visible && (
        <div
          ref={menuRef}
          className={cls("context-menu", className)}
          style={{ left: position.x, top: position.y }}
          role="menu"
        >
          {items.map((item, i) => (
            item.divider ? (
              <div key={`divider-${i}`} className="context-menu-divider" role="separator" />
            ) : (
              <button
                key={item.id || i}
                className={cls("context-menu-item", item.danger && "danger", item.disabled && "disabled")}
                onClick={() => { item.onClick?.(); setVisible(false); }}
                disabled={item.disabled}
                role="menuitem"
              >
                {item.icon && <span style={{ marginRight: "var(--space-2)" }}>{item.icon}</span>}
                {item.label}
                {item.shortcut && <span className="context-menu-shortcut">{item.shortcut}</span>}
              </button>
            )
          ))}
        </div>
      )}
    </>
  );
}

/* ==========================================================================
   DROPDOWN MENU
   ========================================================================== */

export function Dropdown({ trigger, items, align = "right", className = "" }) {
  const [open, setOpen] = useState(false);
  const dropdownRef = useRef(null);
  const triggerRef = useRef(null);

  useClickOutside(dropdownRef, () => setOpen(false), open);
  useClickOutside(triggerRef, () => {}, open);
  useKeyDown("Escape", () => setOpen(false), open);

  const toggle = () => setOpen(!open);

  return (
    <div className={cls("dropdown", open && "open", className)} ref={dropdownRef}>
      <span ref={triggerRef} onClick={toggle}>{trigger}</span>
      <div className="dropdown-menu" style={{ [align]: 0 }}>
        {items.map((item, i) => (
          item.divider ? (
            <div key={`divider-${i}`} className="dropdown-divider" role="separator" />
          ) : (
            <button
              key={item.id || i}
              className={cls("dropdown-item", item.disabled && "disabled")}
              onClick={() => { item.onClick?.(); setOpen(false); }}
              disabled={item.disabled}
              role="menuitem"
            >
              {item.icon && <span style={{ marginRight: "var(--space-2)" }}>{item.icon}</span>}
              {item.label}
              {item.shortcut && <span style={{ marginLeft: "auto", font: "var(--type-mono-sm)", color: "var(--color-text-muted)" }}>{item.shortcut}</span>}
            </button>
          )
        ))}
      </div>
    </div>
  );
}

/* ==========================================================================
   TABS
   ========================================================================== */

export function Tabs({ tabs, activeTab, onChange, className = "" }) {
  return (
    <div className={cls("tabs", className)} role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          className={cls("tab", activeTab === tab.id && "active")}
          onClick={() => onChange?.(tab.id)}
          role="tab"
          aria-selected={activeTab === tab.id}
          aria-controls={`panel-${tab.id}`}
          id={`tab-${tab.id}`}
          disabled={tab.disabled}
        >
          {tab.label}
          {tab.badge && <Badge className="tag-count" style={{ marginLeft: "var(--space-2)" }}>{tab.badge}</Badge>}
        </button>
      ))}
    </div>
  );
}

export function TabPanels({ tabs, activeTab, children, className = "" }) {
  return (
    <div className={cls("tab-panels", className)}>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`panel-${tab.id}`}
          aria-labelledby={`tab-${tab.id}`}
          hidden={activeTab !== tab.id}
          style={{ animation: activeTab === tab.id ? "fade-in var(--transition-standard)" : "none" }}
        >
          {typeof children === "function" ? children(tab) : children}
        </div>
      ))}
    </div>
  );
}

/* ==========================================================================
   AVATAR
   ========================================================================== */

export function Avatar({ src, alt, name, size = "md", className = "", ...props }) {
  const sizeClass = { sm: "avatar-sm", md: "", lg: "avatar-lg", xl: "avatar-xl" }[size];
  const initials = name?.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2);

  return (
    <div className={cls("avatar", sizeClass, className)} {...props}>
      {src ? <img src={src} alt={alt || name || "Avatar"} /> : initials}
    </div>
  );
}

export function AvatarGroup({ avatars = [], max = 5, size = "md", className = "", ...props }) {
  const visible = avatars.slice(0, max);
  const remaining = avatars.length - max;

  return (
    <div className={cls("avatar-group", className)} {...props}>
      {visible.map((avatar, i) => (
        <Avatar key={i} {...avatar} size={size} style={{ marginLeft: i > 0 ? "-8px" : 0, border: "2px solid var(--color-bg)" }} />
      ))}
      {remaining > 0 && (
        <Avatar name={`${remaining}+`} size={size} style={{ marginLeft: "-8px", border: "2px solid var(--color-bg)", background: "var(--color-surface-3)", color: "var(--color-text-muted)" }} />
      )}
    </div>
  );
}

/* ==========================================================================
   DIVIDER
   ========================================================================== */

export function Divider({ vertical = false, className = "", ...props }) {
  return <hr className={cls("divider", vertical && "divider-vertical", className)} {...props} />;
}

/* ==========================================================================
   LOADING OVERLAY
   ========================================================================== */

export function LoadingOverlay({ isLoading, children, message, className = "" }) {
  if (!isLoading) return <>{children}</>;

  return (
    <div className={cls("loading-overlay", className)} style={{ position: "relative", minHeight: "200px" }}>
      {children}
      <div className="loading-overlay-content" style={{
        position: "absolute", inset: 0, display: "flex", flexDirection: "column",
        alignItems: "center", justifyContent: "center", gap: "var(--space-4)",
        background: "rgba(6,9,15,0.8)", backdropFilter: "blur(4px)",
        borderRadius: "var(--radius-lg)", zIndex: 10
      }}>
        <span className="spinner spinner-lg" />
        {message && <p style={{ font: "var(--type-body-sm)", color: "var(--color-text-secondary)" }}>{message}</p>}
      </div>
    </div>
  );
}

/* ==========================================================================
   ANIMATED ENTRANCE — Wrapper for staggered animations
   ========================================================================== */

export function StaggeredEntrance({ children, delay = 50, className = "", ...props }) {
  const childrenArray = React.Children.toArray(children);
  return (
    <div className={cls("staggered-entrance", className)} {...props}>
      {childrenArray.map((child, i) =>
        React.cloneElement(child, {
          style: {
            ...child.props.style,
            animation: `fade-in-up var(--transition-emphasized) var(--ease-out) ${i * delay}ms both`,
            opacity: 0,
          }
        })
      )}
    </div>
  );
}

/* ==========================================================================
   PAGE TRANSITION — AnimatePresence-style
   ========================================================================== */

export function PageTransition({ children, mode = "fade", className = "" }) {
  const [key, setKey] = useState(0);
  const [exiting, setExiting] = useState(false);
  const childrenRef = useRef(children);

  useEffect(() => {
    if (childrenRef.current !== children) {
      setExiting(true);
      const timer = setTimeout(() => {
        setKey(k => k + 1);
        childrenRef.current = children;
        setExiting(false);
      }, mode === "fade" ? 150 : 200);
      return () => clearTimeout(timer);
    }
  }, [children, mode]);

  return (
    <div className={cls("page-transition", className)} style={{ position: "relative" }}>
      <div key={key} style={{ animation: `${mode === "slide" ? "slide-in" : "fade-in"} var(--transition-page) var(--ease-out)` }}>
        {children}
      </div>
    </div>
  );
}

/* ==========================================================================
   RESPONSIVE UTILITIES
   ========================================================================== */

export function Hidden({ lgUp = false, mdDown = false, smDown = false, children }) {
  const [matches, setMatches] = useState(false);

  useEffect(() => {
    let query = "";
    if (lgUp) query = "(min-width: 1024px)";
    else if (mdDown) query = "(max-width: 1023px)";
    else if (smDown) query = "(max-width: 767px)";

    if (!query) return;
    const media = window.matchMedia(query);
    setMatches(media.matches);
    const listener = (e) => setMatches(e.matches);
    media.addEventListener("change", listener);
    return () => media.removeEventListener("change", listener);
  }, [lgUp, mdDown, smDown]);

  if ((lgUp && !matches) || (mdDown && matches) || (smDown && matches)) return null;
  return children;
}

/* ==========================================================================
   EXPORTS
   ========================================================================== */

export const Kpi = MetricCard;

// Re-export types for consumers (commented since this is JS)
// export type { /* no types in JS */ };