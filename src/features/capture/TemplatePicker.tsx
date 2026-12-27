import { Loader2 } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import type { StripLayout } from '@/constants/stripTemplates'

import { CategoryChips } from '@/components/common/CategoryChips'
import { STRIP_LAYOUTS, TEMPLATE_CATEGORIES } from '@/constants/stripTemplates'
import { TemplatePreview } from '@/features/compose/TemplatePreview'
import { useCategoryFilter } from '@/hooks/useCategoryFilter'
import { cn } from '@/lib/utils'
import { usePhotosStore } from '@/store/usePhotosStore'
import { useStripStore } from '@/store/useStripStore'
import {
  templateOptions,
  useTemplate,
  useTemplateName,
  useTemplatesStore,
} from '@/store/useTemplatesStore'

import styles from './TemplatePicker.module.scss'

/**
 * Thumbnail height, shared by both layouts. Sizing by height rather than width keeps
 * the row the same height in either tab, so switching grid doesn't make the rail jump.
 */
const THUMB_HEIGHT = 132

/**
 * Strip template picker, shown in the pre-capture booth.
 *
 * Everyone's own: each member captures against the template *they* picked, so a host on
 * a 4x1 ribbon and a guest on a 2x2 card each get the crop they framed for. Nothing has
 * to agree here — both layouts hold four slots, and every client shapes its own cuts to
 * its own `slotAspect` at capture time.
 *
 * It sits before capture because the template decides how the shots are framed —
 * its slots are landscape on a 4x1 and portrait on a 2x2 — so choosing it up front
 * lets StripPreview show the real crop while there's still time to move.
 *
 * Two steps, because the layouts don't share a paper shape and mixing them in one row
 * made the odd one out read as a broken thumbnail: pick the grid (4x1 / 2x2), then the
 * design within it. The grid toggle holds no state of its own — the open tab is derived
 * from the selected template, so no tab can ever be open on a grid the live template
 * isn't in.
 *
 * A template uploaded in the portal is picked only once its full art has downloaded; until
 * then its tile spins and the current design stays. See `store/useTemplatesStore`.
 */
export function TemplatePicker() {
  const { t } = useTranslation()
  const templateName = useTemplateName()
  const templateId = useStripStore((state) => state.templateId)
  const isCapturing = usePhotosStore((state) => state.isCapturing)

  // Locked during capture: the template fixes each cut's aspect, so switching mid-run
  // would leave shots 1-2 in one shape and 3-4 in another on the same strip.
  const canEdit = !isCapturing
  const selected = useTemplate(templateId)
  const activeLayout = selected.layout

  const listed = useTemplatesStore((state) => state.listed)
  const loaded = useTemplatesStore((state) => state.loaded)
  const loadingId = useTemplatesStore((state) => state.loadingId)
  const optionsByLayout = useMemo(
    () => ({
      '4x1': templateOptions('4x1', { listed, loaded }),
      '2x2': templateOptions('2x2', { listed, loaded }),
    }),
    [listed, loaded]
  )

  // A design still downloading when the shots start, or when this screen goes, isn't chosen.
  useEffect(() => {
    if (isCapturing) useTemplatesStore.getState().cancelSelect()
  }, [isCapturing])
  useEffect(() => () => useTemplatesStore.getState().cancelSelect(), [])

  const select = async (id: string, name: string) => {
    const result = await useTemplatesStore.getState().select(id)
    if (result === 'failed') toast.error(t('templates.loadFailed', { name }))
  }

  // The last design chosen in each grid, so returning to a tab returns to what you had
  // there rather than resetting to its first template.
  const lastPicked = useRef<Partial<Record<StripLayout, string>>>({})
  useEffect(() => {
    lastPicked.current[selected.layout] = selected.id
  }, [selected])

  // A remembered pick can sit past the right edge of the row, so switching back to a
  // grid would show a row with nothing ringed while the header named a design you
  // couldn't see. Only on a grid change — a click is in view by definition.
  const activeOption = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    activeOption.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [activeLayout])

  // Switching grid switches template with it. Otherwise the picker would sit on a tab
  // whose row shows nothing selected while the strip quietly stayed on the other grid's
  // design — the one thing this two-step split must never allow.
  const selectLayout = (layout: StripLayout) => {
    if (layout === activeLayout) return
    const options = optionsByLayout[layout]
    const next = options.find(({ id }) => id === lastPicked.current[layout]) ?? options[0]
    if (next) void select(next.id, templateName(next))
  }

  // Category chips narrow the open grid's row. They only filter what's in view, so the
  // pick can sit under another chip (the desktop header still names it).
  const {
    categories,
    active: category,
    setActive: setCategory,
    visible: options,
  } = useCategoryFilter(TEMPLATE_CATEGORIES, optionsByLayout[activeLayout])

  return (
    <div className={styles.picker}>
      <div className={styles.header}>
        <p className={styles.label}>{t('templates.label')}</p>
        <p className={styles.selected}>{templateName(selected)}</p>
      </div>

      <div className={styles.tabs} role="tablist" aria-label={t('templates.layoutLabel')}>
        {STRIP_LAYOUTS.map((layout) => (
          <button
            key={layout}
            type="button"
            role="tab"
            id={`template-grid-${layout}`}
            aria-selected={layout === activeLayout}
            aria-controls={`template-row-${layout}`}
            disabled={!canEdit}
            className={cn(styles.tab, layout === activeLayout && styles.tabActive)}
            onClick={() => selectLayout(layout)}
          >
            {t(`templates.layout${layout}`)}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id={`template-row-${activeLayout}`}
        aria-labelledby={`template-grid-${activeLayout}`}
        className={styles.panel}
      >
        <CategoryChips
          categories={categories}
          active={category}
          onChange={setCategory}
          labelPrefix="templates.categories"
          disabled={!canEdit}
        />
        <div className={styles.list} role="radiogroup" aria-label={t('templates.label')}>
          {options.map((option) => {
            const name = templateName(option)
            const loading = loadingId === option.id

            return (
              <button
                key={option.id}
                ref={templateId === option.id ? activeOption : undefined}
                type="button"
                role="radio"
                aria-checked={templateId === option.id}
                aria-busy={loading}
                disabled={!canEdit}
                className={cn(styles.option, templateId === option.id && styles.optionActive)}
                onClick={() => void select(option.id, name)}
                aria-label={name}
                title={name}
              >
                <span className={styles.thumbWrap}>
                  <TemplatePreview template={option} height={THUMB_HEIGHT} />
                  {loading && (
                    <span className={styles.loading}>
                      <Loader2 className={styles.loadingSpinner} aria-hidden="true" />
                    </span>
                  )}
                </span>
                <span className={styles.name} style={{ maxWidth: THUMB_HEIGHT * option.aspect }}>
                  {name}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
