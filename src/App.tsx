import { useEffect, useState } from 'react'
import './App.css'
type PlayerResources = Record<string, Record<string, number>>

type RosterPlayer = {
  name: string
  color: string | null
}

type SavedTrackerState = {
  gameUrl: string
  playerResources: PlayerResources
  processedIndices: number[]
  playerRoster?: RosterPlayer[]
}
type GameTab = { id: number; url: string }
const RESOURCE_ICONS: Partial<Record<string, string>> = {
  Lumber: 'https://cdn.colonist.io/dist/assets/card_lumber.cf22f8083cf89c2a29e7.svg',
  Wool: 'https://cdn.colonist.io/dist/assets/card_wool.17a6dea8d559949f0ccc.svg',
  Grain: 'https://cdn.colonist.io/dist/assets/card_grain.09c9d82146a64bce69b5.svg',
  Ore: 'https://cdn.colonist.io/dist/assets/card_ore.117f64dab28e1c987958.svg',
  Brick: 'https://cdn.colonist.io/dist/assets/card_brick.5950ea07a7ea01bc54a5.svg',
  Mystery: 'https://cdn.colonist.io/dist/assets/card_rescardback.03c18312a76028b0d9c9.svg'
  // Add your Wool, Grain, Ore, Brick, and Mystery URLs here.
}
const RESOURCE_TYPES = ['Lumber', 'Brick', 'Wool', 'Grain', 'Ore', 'Mystery'] as const
const PlayerCard = ({ playerName, resources, color }: { playerName: string; resources: Record<string, number>; color: string | null }) => {
  // Ensure all 5 resource types are displayed in consistent order
  const displayResources = RESOURCE_TYPES.map((resourceType) => ({
    name: resourceType,
    count: resources[resourceType] || 0,
  }))
  return (

    <div style={{ marginBottom: '16px', padding: '12px', border: '1px solid #ddd', borderRadius: '4px' }}>
      <h3 style={{ marginTop: 0, marginBottom: '8px', color: color ?? 'inherit' }}>{playerName}</h3>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        {displayResources.map(({ name, count }) => (
          <div key={name} style={{ display: 'flex', justifyContent: 'space-between' }}>
            <div className="resource-card">
              <img src={RESOURCE_ICONS[name]} alt={name} width={32} height={44} />
              <span className="resource-count">{count}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
const EmptyState = () => (
  <p>No resources tracked yet. Waiting for game updates...</p>
)
// const ResourceList = ({ playerResources }: { playerResources: PlayerResources }) => (
// <div>
// {Object.entries(playerResources).map(([playerName, resources]) => (
// <PlayerCard key={playerName} playerName={playerName} resources={resources} />
// ))}
// </div>
// )
function ResourceList({
  playerRoster,
  playerResources,
}: {
  playerRoster: RosterPlayer[]
  playerResources: PlayerResources
}) {
  return (
    <div>
      {playerRoster.map(({ name, color }) => (
        <PlayerCard
          key={name}
          playerName={name}
          resources={playerResources[name] ?? {}}
          color={color}
        />
      ))}
    </div>
  )
}
// Main App Component
function App() {
  const [playerResources, setPlayerResources] = useState<PlayerResources>({})
  const [gameTab, setGameTab] = useState<GameTab | null>(null)
  const [resetError, setResetError] = useState('')
  const [playerRoster, setPlayerRoster] = useState<RosterPlayer[]>([])
  useEffect(() => {
    let active = true
    let revision = 0
    let currentTab: GameTab | null = null
    let refreshPending = false
    const refresh = async () => {
      const request = ++revision
      refreshPending = true
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
        const url = tab?.url
        const nextTab = tab?.id !== undefined && url && new URL(url).hostname === 'colonist.io'
          ? { id: tab.id, url }
          : null
        if (!active || request !== revision) return
        currentTab = nextTab
        setGameTab(nextTab)
        if (!nextTab) {
          setPlayerResources({})
          setPlayerRoster([])
          return
        }

        const key = `colonistTracker:${nextTab.id}`
        const result = await chrome.storage.local.get(key)
        const saved = result[key] as SavedTrackerState | undefined

        if (active && request === revision) {
          const snapshot = saved?.gameUrl === nextTab.url ? saved : undefined
          setPlayerResources(snapshot?.playerResources ?? {})
          setPlayerRoster(snapshot?.playerRoster ?? [])
        }
      } catch (error) {
        console.error('Could not load tracker state:', error)
      } finally {
        if (request === revision) refreshPending = false
      }
    }
    const onStorageChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== 'local') return
      if (refreshPending || (currentTab && changes[`colonistTracker:${currentTab.id}`])) {
        void refresh()
      }
    }
    const onTabUpdated = (_id: number, change: { url?: string; status?: string }) => {
      if (change.url || change.status === 'complete') void refresh()
    }
    const onTabActivated = () => {
      setResetError('')
      void refresh()
    }
    chrome.storage.onChanged.addListener(onStorageChanged)
    chrome.tabs.onActivated.addListener(onTabActivated)
    chrome.tabs.onUpdated.addListener(onTabUpdated)
    void refresh()
    return () => {
      active = false
      chrome.storage.onChanged.removeListener(onStorageChanged)
      chrome.tabs.onActivated.removeListener(onTabActivated)
      chrome.tabs.onUpdated.removeListener(onTabUpdated)
    }
  }, [])
  const handleReset = async () => {
    if (!gameTab) return
    setResetError('')
    try {
      const response = await chrome.tabs.sendMessage(gameTab.id, { type: 'RESET_TRACKER' })
      if (!response?.cleared) setResetError('Could not reset the tracker. Try again.')
    } catch {
      setResetError('Tracker unavailable. Refresh the game tab and try again.')
    }
  }
  //const hasResources = Object.keys(playerResources).length > 0
  return (
    <div style={{ padding: '16px', minWidth: '300px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
        <h2 style={{ marginTop: 0, marginBottom: 0 }}>Player Resources</h2>
        <button type="button" onClick={handleReset} disabled={!gameTab}>
          Reset
        </button>
      </div>
      <div style={{ marginTop: '16px' }}>
        {resetError && <p role="alert">{resetError}</p>}

        {playerRoster.length > 0 ? (
          <ResourceList
            playerRoster={playerRoster}
            playerResources={playerResources}
          />
        ) : (
          <EmptyState />
        )}
      </div>
    </div>
  )
}
export default App
