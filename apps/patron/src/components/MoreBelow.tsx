import { useEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'

// Quick 261231-knn: place after a list. Fades the bottom of the screen and
// shows a down arrow until the end of the list has scrolled into view.
export function MoreBelow() {
  const endRef = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState(false)

  useEffect(() => {
    // The 1px margin absorbs fractional scroll positions.
    const observer = new IntersectionObserver(
      (entries) => setMore(!entries[entries.length - 1].isIntersecting),
      { rootMargin: '0px 0px 1px 0px' },
    )
    observer.observe(endRef.current!)
    return () => observer.disconnect()
  }, [])

  return (
    <>
      <div ref={endRef} className="h-px" />
      <div className={`more-below ${more ? '' : 'more-below-hidden'}`}>
        <button
          aria-label="Show more drinks"
          onClick={() => window.scrollBy({ top: window.innerHeight * 0.7, behavior: 'smooth' })}
        >
          <ChevronDown aria-hidden="true" />
        </button>
      </div>
    </>
  )
}
