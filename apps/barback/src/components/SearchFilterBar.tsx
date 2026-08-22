import { useState } from 'react'
import { Button, Input, Popover } from 'antd'
import { CameraOutlined, PlusOutlined, SearchOutlined } from '@ant-design/icons'
import { useCategories } from '../api/useCategories.js'

interface SearchFilterBarProps {
  query: string
  onQueryChange: (query: string) => void
  categoryId: string | null
  onCategoryChange: (categoryId: string | null) => void
  onAdd: () => void
  addLabel: string
  // D-01: parallel entry point to "Add Ingredient" — opens the photo-based
  // bottle recognition flow (Phase 6).
  // 260821-wia: tapping "Scan bottle" no longer jumps straight to a picker
  // — it opens a choice Popover first (Take Photo / Choose from Library),
  // since no single hidden-input `capture` configuration reliably offers
  // both a camera and a gallery option on every mobile browser (D-02
  // regression fix).
  onTakePhoto: () => void
  onChooseFromLibrary: () => void
}

// Controlled name-search input plus category filter chips (INV-04).
// SearchFilterBar owns no state itself — IngredientsTab holds query and
// categoryId (lifted up in 260812-e8j so the title/Add-button row and this
// search/filter row can render together inside one sticky wrapper; the
// filtered array is still memoized alongside them, now in IngredientList,
// which receives both as props) so this component stays a pure, reusable
// control. The Input's built-in
// `allowClear` is the one-handed clear affordance called out in the plan:
// the owner can reset the query without selecting text.
//
// 260812-jz9: the full-width "Add {Item}" button row IngredientsTab
// previously rendered above this component has been replaced with an
// inline square icon-only button inside SearchFilterBar's own first row,
// driven by the new onAdd/addLabel props — keeping the "Add" affordance
// colocated with the search bar it sits beside rather than as a separate
// full-width row.
export function SearchFilterBar({
  query,
  onQueryChange,
  categoryId,
  onCategoryChange,
  onAdd,
  addLabel,
  onTakePhoto,
  onChooseFromLibrary,
}: SearchFilterBarProps) {
  const { data: categories } = useCategories()
  const [scanChoiceOpen, setScanChoiceOpen] = useState(false)

  return (
    <div className="flex flex-col gap-sm">
      <div className="flex gap-sm items-center">
        <Input
          allowClear
          size="large"
          prefix={<SearchOutlined className="text-zinc-400" />}
          placeholder="Search by name or category"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          style={{ minHeight: 48 }}
          className="flex-1"
        />
        <Button
          type="primary"
          icon={<PlusOutlined />}
          aria-label={addLabel}
          onClick={onAdd}
          style={{ width: 48, height: 48, minWidth: 48, padding: 0 }}
        />
        <Popover
          trigger="click"
          open={scanChoiceOpen}
          onOpenChange={setScanChoiceOpen}
          placement="bottom"
          content={
            <div className="flex flex-col gap-sm" style={{ minWidth: 200 }}>
              <Button
                type="primary"
                block
                style={{ minHeight: 48 }}
                onClick={() => {
                  setScanChoiceOpen(false)
                  onTakePhoto()
                }}
              >
                Take Photo
              </Button>
              <Button
                block
                style={{ minHeight: 48 }}
                onClick={() => {
                  setScanChoiceOpen(false)
                  onChooseFromLibrary()
                }}
              >
                Choose from Library
              </Button>
            </div>
          }
        >
          <Button
            type="primary"
            icon={<CameraOutlined />}
            aria-label="Scan bottle"
            style={{ width: 48, height: 48, minWidth: 48, padding: 0 }}
          />
        </Popover>
      </div>
      <div
        className="flex gap-sm overflow-x-auto pb-xs"
        role="tablist"
        aria-label="Filter by category"
      >
        <CategoryChip label="All" active={categoryId === null} onClick={() => onCategoryChange(null)} />
        {categories?.map((category) => (
          <CategoryChip
            key={category.id}
            label={category.name}
            active={categoryId === category.id}
            onClick={() => onCategoryChange(category.id)}
          />
        ))}
      </div>
    </div>
  )
}

interface CategoryChipProps {
  label: string
  active: boolean
  onClick: () => void
}

// Accent (#22c55e) is reserved by the UI-SPEC for primary CTAs, the
// in-stock indicator, and exactly this active-filter state — unselected
// chips use the secondary surface token instead, never a tint of accent.
function CategoryChip({ label, active, onClick }: CategoryChipProps) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`shrink-0 whitespace-nowrap rounded-full px-md transition-colors ${
        active ? 'bg-bar-accent font-semibold text-zinc-900' : 'bg-bar-surface text-white'
      }`}
      style={{ minHeight: 48 }}
    >
      {label}
    </button>
  )
}
