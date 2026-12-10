import { useState, useRef, useEffect } from 'react'
import { ChevronDown } from 'lucide-react'

export default function ComboboxInput({
  value = '',
  onChange,
  options = [],
  placeholder = '',
  className = '',
  id,
}) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef(null)

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const cleanOptions = Array.from(new Set(options.filter(Boolean)))
  const query = String(value || '').trim().toLowerCase()
  const filtered = query
    ? cleanOptions.filter((opt) => opt.toLowerCase().includes(query))
    : cleanOptions

  return (
    <div ref={containerRef} className="relative">
      <div className="relative flex items-center">
        <input
          id={id}
          type="text"
          value={value}
          onChange={(e) => {
            onChange(e.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          placeholder={placeholder}
          autoComplete="off"
          className={`w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pr-8 text-sm text-slate-900 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20 ${className}`}
        />
        {cleanOptions.length > 0 && (
          <button
            type="button"
            tabIndex={-1}
            onClick={() => setOpen((v) => !v)}
            className="absolute right-2 text-slate-400 hover:text-slate-600"
            aria-label="แสดงรายการที่เคยกรอก"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        )}
      </div>

      {open && filtered.length > 0 && (
        <ul className="absolute z-20 mt-1 max-h-48 w-full overflow-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg text-sm">
          {filtered.map((opt) => (
            <li key={opt}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault()
                  onChange(opt)
                  setOpen(false)
                }}
                className="w-full px-3 py-1.5 text-left text-slate-700 hover:bg-amber-50 hover:text-amber-900"
              >
                {opt}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
