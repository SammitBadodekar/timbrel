import { useId, useState, type CSSProperties, type ReactNode } from "react";
import {
  MODAL_STEM_KINDS,
  STEM_CATALOG,
  STEM_LABELS,
  isRefinedStem,
  stemMatches,
  type StemKind,
} from "@core/stems";
import { Check, ChevronDown, ChevronRight, LayoutGrid, Merge, Split, Undo2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import {
  CATALOG_SIZE,
  FAMILIES,
  MORE_ROW,
  applySplit,
  consequence,
  fullLabel,
  inFamily,
  joinLabels,
  overlapsOf,
  restoreFamily,
  shortName,
  sortStems,
  type Family,
  type SplitOption,
} from "./model";
import { ActionSheet } from "./ActionSheet";
import { hue } from "./hue";
import { PHONE_QUERY, useMedia } from "./sheet";

export interface PickerOps {
  stems: StemKind[];
  pending: StemKind | null;
  toggle: (kind: StemKind) => void;
  arm: (kind: StemKind) => void;
  replace: (kind: StemKind) => void;
  /** `focus`: the chip that should take focus once the new layout lands. */
  commit: (next: StemKind[], focus?: StemKind) => void;
}

export function StemChip({
  kind,
  ops,
  dimmed,
  label,
}: {
  kind: StemKind;
  ops: PickerOps;
  /** Visible label inside a family ("Full vocals", "Acoustic"); the stem name stays accessible. */
  label?: string;
  /** Force the overlap look (alternates in a split family). */
  dimmed?: boolean;
}) {
  const selected = ops.stems.includes(kind);
  const overlaps = !selected && overlapsOf(ops.stems, kind).length > 0;
  const dim = dimmed || overlaps;
  return (
    <button
      type="button"
      className="pk-chip"
      data-flip={kind}
      data-kind={kind}
      aria-pressed={selected}
      data-dim={dim || undefined}
      data-armed={(dim && ops.pending === kind) || undefined}
      style={{ "--hue": hue(kind) } as CSSProperties}
      title={
        isRefinedStem(kind)
          ? "Split by a second specialist model, so it takes a little longer"
          : undefined
      }
      onClick={() => (dim ? ops.arm(kind) : ops.toggle(kind))}
    >
      <span className="pk-dot" aria-hidden="true" />
      {label && label !== STEM_LABELS[kind] ? (
        <>
          <span aria-hidden="true">{label}</span>
          <span className="sr-only">{STEM_LABELS[kind]}</span>
        </>
      ) : (
        STEM_LABELS[kind]
      )}
      {selected && <Check className="pk-check" size={12} strokeWidth={2.6} aria-hidden="true" />}
    </button>
  );
}

/** "Split vocals · 7 stems · 2 songs": one grammar for every action, cost in full white. */
function ActionLabel({ verb, current, next }: { verb: string; current: number; next: number }) {
  const c = consequence(current, next);
  return (
    <span className="pk-action-text">
      <span className="pk-action-verb">{verb}</span>
      <span className="pk-action-meta">
        {" · "}
        {c.stems}
        {" · "}
      </span>
      <span className="pk-action-cost" data-over={!c.allowed || undefined}>
        {c.cost}
      </span>
    </span>
  );
}

function Action({
  icon,
  verb,
  next,
  ops,
  onClick,
  flip,
  trailing,
  ...rest
}: {
  icon: ReactNode;
  verb: string;
  next: StemKind[];
  ops: PickerOps;
  onClick?: () => void;
  flip: string;
  trailing?: ReactNode;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const c = consequence(ops.stems.length, next.length);
  return (
    <button
      type="button"
      className="pk-act"
      data-flip={flip}
      aria-disabled={!c.allowed || undefined}
      onClick={() => c.allowed && onClick?.()}
      {...rest}
    >
      {icon}
      <ActionLabel verb={verb} current={ops.stems.length} next={next.length} />
      {trailing}
    </button>
  );
}

function SplitAction({ family, ops }: { family: Family; ops: PickerOps }) {
  const options = family.options.filter((o) => o.stems.length > 1);
  const phone = useMedia(PHONE_QUERY),
    [sheet, setSheet] = useState(false);
  const apply = (option: SplitOption) =>
    ops.commit(applySplit(ops.stems, family, option), sortStems(option.stems)[0]);
  const first = applySplit(ops.stems, family, options[0]!);
  const icon = <Split size={14} aria-hidden="true" />;
  if (options.length === 1)
    return (
      <Action
        icon={icon}
        verb={family.verb}
        next={first}
        ops={ops}
        flip={`${family.base}-split`}
        onClick={() => apply(options[0]!)}
      />
    );
  const caret = <ChevronDown size={13} aria-hidden="true" className="pk-caret" />;
  // Phone: the same choices as an action sheet (trays, not popovers).
  if (phone)
    return (
      <>
        <Action
          icon={icon}
          verb={family.verb}
          next={first}
          ops={ops}
          flip={`${family.base}-split`}
          trailing={caret}
          aria-haspopup="dialog"
          aria-expanded={sheet}
          onClick={() => setSheet(true)}
        />
        <ActionSheet
          open={sheet}
          onOpenChange={setSheet}
          title={family.verb}
          description="Each part gets its own lane in the mixer."
          options={options.map((option) => {
            const next = applySplit(ops.stems, family, option),
              c = consequence(ops.stems.length, next.length);
            return {
              id: option.id,
              heading: option.heading,
              detail: option.name,
              cost: `${c.stems} · ${c.cost}`,
              disabled: !c.allowed,
              onSelect: () => apply(option),
            };
          })}
        />
      </>
    );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="pk-act" data-flip={`${family.base}-split`}>
          {icon}
          <ActionLabel verb={family.verb} current={ops.stems.length} next={first.length} />
          {caret}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="pk-menu" align="start" sideOffset={6}>
        {options.map((option) => {
          const next = applySplit(ops.stems, family, option),
            c = consequence(ops.stems.length, next.length);
          return (
            <DropdownMenuItem
              key={option.id}
              className="pk-menu-item"
              disabled={!c.allowed}
              onSelect={() => apply(option)}
            >
              <span className="pk-menu-head">
                {option.heading}
                <span>{option.name}</span>
              </span>
              <span className="pk-menu-cost">
                {c.stems} · <b>{c.cost}</b>
              </span>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ReplaceLine({
  target,
  ops,
  subject,
}: {
  target: StemKind;
  ops: PickerOps;
  /** Short name for the button ("acoustic"); defaults to the label. */
  subject?: string;
}) {
  const overlaps = sortStems(overlapsOf(ops.stems, target));
  if (!overlaps.length) return null;
  const next = [...ops.stems.filter((k) => !overlaps.includes(k)), target];
  return (
    <div className="pk-overlap" data-flip={`overlap-${target}`}>
      <span className="pk-overlap-text">
        {STEM_LABELS[target]} overlaps with {joinLabels(overlaps)}
      </span>
      <Action
        icon={<Merge size={14} aria-hidden="true" />}
        verb={`Replace with ${subject ?? STEM_LABELS[target].toLowerCase()}`}
        next={next}
        ops={ops}
        flip={`replace-${target}`}
        onClick={() => ops.replace(target)}
      />
    </div>
  );
}

function GroupLine({
  label,
  beta,
  children,
  indent,
}: {
  label?: string;
  beta?: boolean;
  children: ReactNode;
  indent?: boolean;
}) {
  return (
    <div className="pk-line">
      <span className="pk-group-label">
        {label}
        {beta && <span className="pk-beta">Beta</span>}
      </span>
      <div className="pk-choices" data-indent={indent || undefined}>
        {children}
      </div>
    </div>
  );
}

function FamilyRow({ family, ops }: { family: Family; ops: PickerOps }) {
  const [more, setMore] = useState(false);
  const moreId = useId();
  const members = ops.stems.filter((k) => inFamily(k, family)),
    children = members.filter((k) => k !== family.base);
  const beta = family.descendants.some((k) => STEM_CATALOG[k].beta);
  if (!children.length) {
    const canSplit =
      members.includes(family.base) && family.options.some((o) => o.stems.length > 1);
    return (
      <div className="pk-group">
        <GroupLine label={family.label} beta={beta}>
          <StemChip kind={family.base} ops={ops} label={fullLabel(family)} />
          {canSplit && <SplitAction family={family} ops={ops} />}
        </GroupLine>
        {ops.pending === family.base && (
          <GroupLine>
            <ReplaceLine target={family.base} ops={ops} />
          </GroupLine>
        )}
      </div>
    );
  }
  const option =
    family.options.find((o) => o.stems.includes(children[0]!)) ?? family.options[0]!;
  const shown = sortStems([...new Set([...option.stems, ...children])]);
  const alternates = family.options.filter((o) => o !== option);
  const pendingRow = ops.pending && shown.includes(ops.pending) ? ops.pending : null;
  return (
    <div className="pk-group" data-split>
      <GroupLine label={family.label} beta={beta}>
        {shown.map((kind) => (
          <StemChip key={kind} kind={kind} ops={ops} />
        ))}
        <Action
          icon={<Undo2 size={14} aria-hidden="true" />}
          verb={`Use ${fullLabel(family).toLowerCase()}`}
          next={restoreFamily(ops.stems, family)}
          ops={ops}
          flip={`${family.base}-restore`}
          onClick={() => ops.commit(restoreFamily(ops.stems, family), family.base)}
        />
      </GroupLine>
      {pendingRow && (
        <GroupLine>
          <ReplaceLine target={pendingRow} ops={ops} />
        </GroupLine>
      )}
      {alternates.length > 0 && (
        <>
          <GroupLine>
            <button
              type="button"
              className="pk-disclose-sm"
              aria-expanded={more}
              aria-controls={moreId}
              data-flip={`${family.base}-options`}
              onClick={() => setMore(!more)}
            >
              <ChevronDown size={14} aria-hidden="true" className="pk-chevron" />
              {family.label} options
            </button>
          </GroupLine>
          <div id={moreId} hidden={!more}>
            {alternates.flatMap((alt) => {
              const lines = [
                {
                  id: alt.id,
                  verb: `Use ${alt.name}`,
                  next: applySplit(ops.stems, family, alt),
                  focus: sortStems(alt.stems)[0],
                },
                // "Use one acoustic track": a single instrument in place of the split.
                ...(family.base === "guitar" ? alt.stems : []).map((k) => ({
                  id: k,
                  verb: `Use one ${shortName(k, family.base)} track`,
                  next: [...ops.stems.filter((s) => !inFamily(s, family)), k],
                  focus: k,
                })),
              ];
              return lines.map((l) => (
                <GroupLine key={l.id} indent>
                  <Action
                    icon={<Split size={14} aria-hidden="true" />}
                    verb={l.verb}
                    next={l.next}
                    ops={ops}
                    flip={`${family.base}-alt-${l.id}`}
                    onClick={() => ops.commit(l.next, l.focus)}
                  />
                </GroupLine>
              ));
            })}
          </div>
        </>
      )}
    </div>
  );
}

function KeysRow({ ops }: { ops: PickerOps }) {
  const pending = ops.pending && MORE_ROW.includes(ops.pending) ? ops.pending : null;
  return (
    <div className="pk-group">
      <GroupLine label="Keys">
        {MORE_ROW.map((kind) => (
          <StemChip key={kind} kind={kind} ops={ops} />
        ))}
      </GroupLine>
      {pending && (
        <GroupLine>
          <ReplaceLine target={pending} ops={ops} />
        </GroupLine>
      )}
    </div>
  );
}

/** Parts picked from search or Browse that have no row of their own. */
function AddedRow({ ops }: { ops: PickerOps }) {
  const extras = ops.stems.filter(
    (k) => !FAMILIES.some((f) => inFamily(k, f)) && !MORE_ROW.includes(k),
  );
  if (!extras.length) return null;
  return (
    <div className="pk-group">
      <GroupLine label="Also">
        {sortStems(extras).map((kind) => (
          <StemChip key={kind} kind={kind} ops={ops} />
        ))}
      </GroupLine>
    </div>
  );
}

export function FamilyRows({ ops, onBrowse }: { ops: PickerOps; onBrowse: () => void }) {
  return (
    <>
      {FAMILIES.map((family) => (
        <FamilyRow key={family.base} family={family} ops={ops} />
      ))}
      <KeysRow ops={ops} />
      <AddedRow ops={ops} />
      <button type="button" className="pk-browse-row" onClick={onBrowse}>
        <LayoutGrid size={14} aria-hidden="true" />
        <span className="pk-browse-label">Browse all {CATALOG_SIZE} instruments</span>
        <span className="pk-browse-sub">Strings, brass, woodwinds, percussion, FX…</span>
        <ChevronRight size={16} aria-hidden="true" className="pk-browse-chevron" />
      </button>
    </>
  );
}

/** Search results and "Browse all", grouped by the catalog's own groups. */
export function CatalogResults({ ops, query }: { ops: PickerOps; query: string }) {
  const groups = [...new Set(MODAL_STEM_KINDS.map((k) => STEM_CATALOG[k].group))];
  const visible = groups
    .map((group) => ({
      group,
      kinds: (MODAL_STEM_KINDS as readonly StemKind[]).filter(
        (k) => STEM_CATALOG[k].group === group && stemMatches(k, query),
      ),
    }))
    .filter((g) => g.kinds.length);
  if (!visible.length)
    return (
      <p className="pk-empty" role="status">
        No instrument matches “{query.trim()}”. Anything not listed lands in Other.
      </p>
    );
  return (
    <>
      {visible.map(({ group, kinds }) => (
        <div key={group} className="pk-group">
          <GroupLine label={group}>
            {kinds.map((kind) => (
              <StemChip key={kind} kind={kind} ops={ops} />
            ))}
          </GroupLine>
          {ops.pending && kinds.includes(ops.pending) && (
            <GroupLine>
              <ReplaceLine target={ops.pending} ops={ops} />
            </GroupLine>
          )}
        </div>
      ))}
    </>
  );
}
