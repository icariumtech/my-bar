import { useEffect, useState } from 'react'
import { Button } from 'antd'
import { FullScreenHeader } from '../FullScreenHeader.js'

export interface ScanBottleViewProps {
  photo: File
  loading: boolean
  onUsePhoto: () => void
  onRetake: () => void
  onBack: () => void
}

// D-03: full-screen photo-review step shown before any Claude Vision call
// is made — the owner confirms/retakes the picked photo first. Mirrors
// AddEditIngredientView's outer shell (header + main with BottomTabBar
// clearance) exactly, per the UI-SPEC "Photo Preview Screen" section.
export function ScanBottleView({ photo, loading, onUsePhoto, onRetake, onBack }: ScanBottleViewProps) {
  const [objectUrl, setObjectUrl] = useState<string>('')

  // Revoke the previous blob URL whenever `photo` changes or this view
  // unmounts, so repeated scan attempts don't leak blob URLs.
  useEffect(() => {
    const url = URL.createObjectURL(photo)
    setObjectUrl(url)
    return () => {
      URL.revokeObjectURL(url)
    }
  }, [photo])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <FullScreenHeader onBack={onBack} title="Review photo" />
      <main
        style={{
          flex: 1,
          padding: 16,
          paddingBottom: 'calc(16px + 48px + env(safe-area-inset-bottom))',
          overflow: 'auto',
        }}
      >
        {objectUrl && (
          <img
            src={objectUrl}
            alt="Bottle preview"
            style={{ maxWidth: '100%', height: 'auto', objectFit: 'contain', display: 'block', margin: '0 auto' }}
          />
        )}

        <div className="flex flex-col gap-sm" style={{ marginTop: 16 }}>
          <Button
            type="primary"
            onClick={onUsePhoto}
            loading={loading}
            disabled={loading}
            block
            style={{ minHeight: 48 }}
          >
            Use this photo
          </Button>
          <Button onClick={onRetake} disabled={loading} block style={{ minHeight: 48 }}>
            Retake
          </Button>
          {loading && (
            <p className="text-white" style={{ textAlign: 'center' }}>
              Recognizing bottle...
            </p>
          )}
        </div>
      </main>
    </div>
  )
}
