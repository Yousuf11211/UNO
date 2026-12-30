import { useEffect, useState, useRef, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig, motion } from 'motion/react'
import {
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Dices,
  DoorOpen,
  Expand,
  LogIn,
  Minimize,
  Plus,
  Settings,
  Volume2,
  VolumeX,
  X,
  UserRound,
  ArrowRight,
} from 'lucide-react'
import '@fontsource-variable/outfit'
import '@fontsource/luckiest-guy/latin-400.css'
import './style.css'
import { Wordmark, Avatar, Hero, names, preload } from './art'
import { defaults, type Action, type View, type PublicRules as Rules } from './game'
import { Table } from './table'
import { Lobby, Powers, RuleForm, Guide, Toggle } from './room'
import { BubbleContext, RoomChat } from './room-chat'
import type { ChatMessage } from './chat'

type Dialog =
  'join' | 'create' | 'rules' | 'settings' | 'guide' | 'leave' | 'pin' | 'powers' | 'avatars' | ''
const gesture = { taps: 5, windowMs: 4000 }
const query = new URLSearchParams(location.search)
const invite = query.get('join')?.match(/^\d{6}$/)?.[0] || ''
const active = query.get('room')?.match(/^\d{6}$/)?.[0] || ''
const storage = (key: string, value?: string) => {
  try {
    if (value != null) localStorage.setItem('flip.' + key, value)
    return localStorage.getItem('flip.' + key)
  } catch {
    return null
  }
}
function Modal({
  title,
  close,
  children,
  wide,
  error,
}: {
  title: string
  close: () => void
  children: ReactNode
  wide: boolean
  error: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (wide) d.show()
    else d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={'panel modal ' + (wide ? 'wide' : '')}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modalContent">
        <div className="row stickyHead">
          <h2>{title}</h2>
          <button aria-label="Close" className="mini" onClick={close}>
            <X />
          </button>
        </div>
        {error && (
          <div className="notice" role="alert">
            {error}
          </div>
        )}
        {children}
      </div>
    </dialog>
  )
}
let audio: AudioContext | undefined
function clickSound() {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
    const osc = audio.createOscillator(),
      g = audio.createGain(),
      now = audio.currentTime
    osc.frequency.setValueAtTime(600, now)
    osc.frequency.exponentialRampToValueAtTime(360, now + 0.07)
    g.gain.setValueAtTime(0.045, now)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07)
    osc.connect(g).connect(audio.destination)
    osc.start()
    osc.stop(now + 0.075)
  } catch {
    /* sound unavailable */
  }
}
function App() {
  const [name, setName] = useState(storage('name') || '')
  const [avatar, setAvatar] = useState(names[Number(storage('avatar'))] ? Number(storage('avatar')) : 0)
  const [sound, setSound] = useState(storage('sound') !== 'off')
  const [reduce, setReduce] = useState(storage('reduce') === 'true')
  const [full, setFull] = useState(!!document.fullscreenElement)
  const [modal, show] = useState<Dialog>(invite ? 'join' : '')
  const [code, setCode] = useState(active)
  const [input, setInput] = useState(invite)
  const [game, setGame] = useState<View>()
  const [bubbles, setBubbles] = useState(new Map<string, ChatMessage>())
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [online, setOnline] = useState(navigator.onLine)
  const [connection, setConnection] = useState<WebSocket>()
  const connected = !!connection
  const [reconnecting, setReconnecting] = useState(false)
  const [clock, setClock] = useState(0)
  const [publicRooms, setPublic] = useState<
    { name: string; code: string; count: number; max: number }[]
  >([])
  const socket = useRef<WebSocket | null>(null)
  const wantsPanel = useRef(false)
  const nameRef = useRef<HTMLInputElement>(null)
  const taps = useRef<number[]>([])
  const sending = useRef<number | null>(null)
  function emblem() {
    if (!game || !game.rules.private || game.phase === 'over' || game.phase === 'dealing') return
    const now = performance.now()
    taps.current = taps.current.filter((time) => now - time <= gesture.windowMs)
    taps.current.push(now)
    if (taps.current.length >= gesture.taps) {
      taps.current = []
      if (game.access) openPanel()
      else dialog('pin')
    }
  }
  function send(a: Action) {
    setErr('')
    if (socket.current?.readyState === 1) {
      if (game && ['play', 'draw', 'bonus', 'callUno', 'catchUno'].includes(a.type)) {
        if (sending.current !== null) return
        sending.current = game.revision
      }
      socket.current.send(JSON.stringify({ ...a, round: game?.round, revision: game?.revision }))
    } else setErr('Reconnecting. Try again shortly.')
  }
  function dialog(next: Dialog = '') {
    if (modal === 'powers' && next !== 'powers') send({ type: 'hide' })
    wantsPanel.current = false
    show(next)
    setErr('')
  }
  function leave() {
    wantsPanel.current = false
    if ((game?.phase === 'lobby' || game?.phase === 'over') && connected) send({ type: 'leave' })
    setCode('')
    setGame(undefined)
    setConnection(undefined)
    show('')
    setErr('')
    setInput('')
    history.replaceState(null, '', '/')
  }
  useEffect(() => {
    storage('name', name)
    storage('avatar', String(avatar))
    storage('sound', sound ? 'on' : 'off')
    storage('reduce', String(reduce))
  }, [name, avatar, sound, reduce])
  useEffect(() => {
    const update = () => setFull(!!document.fullscreenElement),
      network = () => setOnline(navigator.onLine)
    document.addEventListener('fullscreenchange', update)
    window.addEventListener('online', network)
    window.addEventListener('offline', network)
    fetch('/api/health')
      .then((r) => setOnline(r.ok))
      .catch(() => setOnline(false))
    return () => {
      document.removeEventListener('fullscreenchange', update)
      window.removeEventListener('online', network)
      window.removeEventListener('offline', network)
    }
  }, [])
  useEffect(() => {
    if (modal === 'join')
      fetch('/api/public')
        .then((r) => r.json())
        .then(setPublic)
        .catch(() => setPublic([]))
  }, [modal])
  useEffect(() => {
    if (!code) return
    let stop = false,
      retries = 0,
      timeout = 0,
      heartbeat = 0
    const bubbleTimers = new Map<string, number>()
    setBubbles(new Map())
    sending.current = null
    taps.current = []
    preload()
    const end = (msg: string) => {
      setCode('')
      setConnection(undefined)
      setGame(undefined)
      show('')
      setErr(msg)
      history.replaceState(null, '', '/')
    }
    async function connect() {
      try {
        const res = await fetch('/api/room/' + code, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{"resume":true}',
          signal: AbortSignal.timeout(12000),
        })
        if (stop) return
        if (!res.ok) {
          if (res.status >= 500) throw Error()
          end((await res.json()).error)
          return
        }
        const ws = new WebSocket(
          (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/room/' + code,
        )
        socket.current = ws
        let last = Date.now()
        heartbeat = window.setInterval(() => {
          if (Date.now() - last > 55000) ws.close()
          else if (ws.readyState === 1) ws.send('ping')
        }, 20000)
        ws.onmessage = ({ data }) => {
          last = Date.now()
          if (stop || data === 'pong') return
          const { state, error, now, chat } = JSON.parse(data) as {
            state: View
            error?: string
            now: number
            chat?: ChatMessage
          }
          if (chat) {
            const { sender } = chat
            clearTimeout(bubbleTimers.get(sender))
            setBubbles((old) => new Map(old).set(sender, chat))
            bubbleTimers.set(
              sender,
              window.setTimeout(() => {
                bubbleTimers.delete(sender)
                setBubbles((old) => {
                  const next = new Map(old)
                  next.delete(sender)
                  return next
                })
              }, 4500),
            )
            return
          }
          // Chat frames have their own listener and never acknowledge a game action.
          if (!state && !error) return
          if (error || state.revision !== sending.current) sending.current = null
          if (error) {
            wantsPanel.current = false
            setErr(error)
            return
          }
          retries = 0
          setReconnecting(false)
          setConnection(ws)
          setOnline(true)
          setClock(now - Date.now())
          setGame(state)
          if (wantsPanel.current && state.panel) {
            show('powers')
            wantsPanel.current = false
          }
          show((old) => {
            if (state.phase === 'dealing' && (old === 'powers' || old === 'pin')) {
              return ''
            }
            if ((old === 'powers' && !state.panel) || (old === 'pin' && !state.rules.private)) return ''
            if ((old === 'powers' || old === 'pin') && state.phase === 'over') return ''
            if (old === 'rules' && (state.phase !== 'lobby' || state.me !== state.host)) return ''
            return old
          })
        }

        ws.onclose = (e) => {
          clearInterval(heartbeat)
          if (stop) return
          sending.current = null
          setConnection(undefined)
          show('')
          wantsPanel.current = false
          setGame((g) => (g ? { ...g, panel: undefined } : g))
          if ([4001, 4003, 4004].includes(e.code)) {
            end(e.reason)
            return
          }
          retry()
        }
      } catch {
        retry()
      }
    }
    function retry() {
      if (!stop) {
        setReconnecting(true)
        timeout = window.setTimeout(connect, Math.min(10000, 600 * 2 ** retries++))
      }
    }
    void connect()
    return () => {
      stop = true
      bubbleTimers.forEach((timer) => clearTimeout(timer))
      clearTimeout(timeout)
      clearInterval(heartbeat)
      socket.current?.close()
      socket.current = null
    }
  }, [code])
  async function enter(rules?: Rules, joinCode = input) {
    if (!name.trim()) {
      setErr('Enter your nickname first')
      nameRef.current?.focus()
      return
    }
    setBusy(true)
    setReconnecting(false)
    setErr('')
    try {
      const res = await fetch(rules ? '/api/create' : '/api/room/' + joinCode, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, avatar, rules }, (key, v) => (key === 'powers' ? undefined : v)),
        signal: AbortSignal.timeout(12000),
      })
      const data = await res.json()
      if (!res.ok) {
        setErr(data.error)
        return
      }
      history.replaceState(null, '', '/?room=' + data.code)
      setCode(data.code)
      dialog()
    } catch {
      setErr('Could not connect. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }
  const nickname = (
    <label className="nickname">
      Nickname
      <div className="nameField">
        <UserRound size={21} />
        <input
          ref={nameRef}
          value={name}
          placeholder="Enter your nickname"
          maxLength={18}
          autoComplete="nickname"
          onChange={(e) => {
            setName(e.target.value)
            setErr('')
          }}
        />
        <button
          type="button"
          onClick={() => {
            setName(
              ['Lucky', 'Neon', 'Cosmic', 'Turbo', 'Sunny', 'Spicy', 'Funky', 'Quick'][
                Math.floor(Math.random() * 8)
              ] +
                ['Cat', 'Panda', 'Nova', 'Bunny', 'Bear', 'Frog', 'Boo', 'Tiger'][avatar] +
                Math.floor(Math.random() * 100),
            )
            setErr('')
          }}
          aria-label="Random nickname"
          title="Random nickname"
        >
          <Dices />
        </button>
      </div>
    </label>
  )
  const toggleSound = () => setSound(!sound)
  const fullscreen = () =>
    void (full ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() =>
      setErr('Fullscreen unavailable'),
    )
  const titles = {
    create: 'Create Game',
    join: 'Join Game',
    rules: 'Room settings',
    settings: 'Settings',
    guide: 'How to play',
    pin: 'Access Code',
    powers: 'Private Controls',
    leave: 'Leave room?',
    avatars: 'Choose your avatar',
  }
  const atTable = game && game.phase !== 'lobby'
  function openPanel(pin?: string) {
    wantsPanel.current = true
    send(pin ? { type: 'unlock', pin } : { type: 'open' })
  }
  return (
    <MotionConfig reducedMotion={reduce ? 'always' : 'user'}>
      <div
        className={
          'shell ' +
          (atTable ? 'atTable ' : '') +
          (modal === 'powers' ? 'docked ' : '') +
          (reduce ? 'reduce' : '')
        }
        onClickCapture={(e) => {
          if (sound && (e.target as Element).closest('button')) clickSound()
        }}
      >
        <div className="sky" aria-hidden="true">
          <div />
          <div />
        </div>
        <header>
          <div className="brand">
            {game ? (
              <button className="emblem" aria-label="UNO emblem" onClick={emblem}>
                <img src="/uno.svg" draggable={false} alt="" />
              </button>
            ) : (
              <img src="/uno.svg" alt="" />
            )}
            <Wordmark />
          </div>
          {atTable && (
            <div className="match-info">
              Room {code}
              <i />
              Round {game.round}
            </div>
          )}
          <nav>
            {game && (
              <RoomChat
                key={game.me}
                me={game.me}
                connection={connection}
                myTurn={game.phase === 'playing' && game.turn === game.me}
              />
            )}
            {game && (
              <button
                className="control"
                title="Leave room"
                aria-label="Leave room"
                onClick={() => dialog('leave')}
              >
                <DoorOpen />
              </button>
            )}
            <button className="control help" aria-label="How to play" onClick={() => dialog('guide')}>
              <CircleHelp />
              <span>How to play</span>
            </button>
            <b className="separator" />
            <button
              className="control sound"
              aria-label={sound ? 'Mute sounds' : 'Enable sounds'}
              title={sound ? 'Mute sounds' : 'Enable sounds'}
              onClick={toggleSound}
            >
              {sound ? <Volume2 /> : <VolumeX />}
            </button>
            {document.fullscreenEnabled && (
              <button
                className="control expand"
                aria-label="Fullscreen"
                title="Fullscreen"
                onClick={fullscreen}
              >
                {full ? <Minimize /> : <Expand />}
              </button>
            )}
            <button
              className="control"
              aria-label="Settings"
              title="Settings"
              onClick={() => dialog('settings')}
            >
              <Settings />
            </button>
          </nav>
        </header>
        {!code ? (
          <main className="menu">
            <Hero />
            <motion.section
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="panel player"
            >
              <div className="choose">
                <button
                  className="control"
                  aria-label="Previous avatar"
                  onClick={() => setAvatar((avatar + 7) % 8)}
                >
                  <ChevronLeft />
                </button>
                <button
                  className="portrait"
                  onClick={() => dialog('avatars')}
                  aria-label="Choose avatar"
                >
                  <Avatar index={avatar} />
                </button>
                <button
                  className="control"
                  aria-label="Next avatar"
                  onClick={() => setAvatar((avatar + 1) % 8)}
                >
                  <ChevronRight />
                </button>
              </div>
              {nickname}
              <div className="actions">
                <button
                  className="btn primary"
                  onClick={() => {
                    if (!name.trim()) {
                      setErr('Enter your nickname first')
                      nameRef.current?.focus()
                    } else dialog('create')
                  }}
                >
                  <Plus />
                  Create Game
                </button>
                <button className="btn gold" onClick={() => dialog('join')}>
                  <LogIn />
                  Join Game
                </button>
              </div>
            </motion.section>
          </main>
        ) : !game ? (
          <main className="center">
            <div className="panel box stack">
              <h2>Connecting to {code}…</h2>
              {reconnecting && <p>Connection failed. Retrying automatically…</p>}
              <button className="btn" onClick={leave}>
                Back to menu
              </button>
            </div>
          </main>
        ) : (
          <main className="center">
            <BubbleContext.Provider value={game.rules.chatBubbles ? bubbles : undefined}>
              {game.phase === 'lobby' ? (
                <Lobby game={game} code={code} send={send} configure={() => dialog('rules')} />
              ) : (
                <Table
                  key={game.round}
                  game={game}
                  send={send}
                  clock={clock}
                  connected={connected}
                  reduce={reduce}
                  blocked={!!modal && modal !== 'powers'}
                />
              )}
            </BubbleContext.Provider>
          </main>
        )}
        {!modal && (err || (code && !connected && game)) && (
          <button role="alert" onClick={() => setErr('')} className="toast">
            {err || 'Reconnecting…'}
          </button>
        )}
        <footer>
          <span>
            <i className={online && (!code || connected) ? 'live' : ''} />
            {!online ? 'Offline' : code && !connected ? 'Connecting' : 'Online'}
          </span>
          <span>{code ? 'Room ' + code : 'v1.0.0'}</span>
        </footer>
        {modal && (
          <Modal
            key={modal}
            title={titles[modal]}
            close={() => dialog()}
            wide={modal === 'powers'}
            error={err}
          >
            {modal === 'avatars' && (
              <div className="grid grid-cols-4 gap-3">
                {names.map((n, i) => (
                  <button
                    className="portrait"
                    key={n}
                    onClick={() => {
                      setAvatar(i)
                      dialog()
                    }}
                  >
                    <Avatar index={i} />
                  </button>
                ))}
              </div>
            )}
            {modal === 'settings' && (
              <div className="stack">
                <Toggle label="Sound effects" value={sound} onChange={toggleSound} />
                {document.fullscreenEnabled && (
                  <Toggle label="Fullscreen" value={full} onChange={fullscreen} />
                )}
                <Toggle label="Reduce motion" value={reduce} onChange={setReduce} />
                <button className="btn primary" onClick={() => dialog()}>
                  Done
                </button>
              </div>
            )}
            {modal === 'guide' && <Guide />}
            {modal === 'leave' && (
              <div className="stack">
                <p>
                  {game && ['playing', 'preparing', 'dealing'].includes(game.phase)
                    ? 'Your seat stays reserved. Use the same browser and room code to return.'
                    : 'Your seat will be released.'}
                </p>
                <button className="btn gold" onClick={leave}>
                  Leave room
                </button>
              </div>
            )}
            {modal === 'create' && <RuleForm initial={defaults} busy={busy} save={enter} />}
            {modal === 'rules' && game && (
              <RuleForm
                initial={game.rules}
                edit
                save={(rules) => {
                  send({ type: 'settings', rules })
                  show('')
                }}
              />
            )}
            {modal === 'join' && (
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault()
                  void enter()
                }}
              >
                {nickname}
                <label>
                  Room code
                  <input
                    autoFocus={!!name}
                    className="field digits"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="000000"
                    value={input}
                    onChange={(e) => setInput(e.target.value.replace(/\D/g, ''))}
                  />
                </label>
                <button className="btn gold" disabled={busy || input.length !== 6}>
                  Join Game
                  <ArrowRight />
                </button>
                {publicRooms.length > 0 && (
                  <>
                    <h3>Public rooms</h3>
                    {publicRooms.map((r) => (
                      <button
                        type="button"
                        key={r.code}
                        className="row listing"
                        onClick={() => void enter(undefined, r.code)}
                      >
                        {r.name}
                        <span>
                          {r.count}/{r.max} →
                        </span>
                      </button>
                    ))}
                  </>
                )}
              </form>
            )}
            {modal === 'pin' && (
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault()
                  const field = e.currentTarget.elements.namedItem('pin') as HTMLInputElement
                  openPanel(field.value)
                  field.value = ''
                }}
              >
                <input
                  autoFocus
                  required
                  type="password"
                  name="pin"
                  aria-label="Access code"
                  pattern="[0-9]{6}"
                  inputMode="numeric"
                  className="field digits"
                  maxLength={6}
                  autoComplete="off"
                />
                <button className="btn primary">Continue</button>
              </form>
            )}
            {modal === 'powers' && game?.panel && (
              <Powers key={game.phase} clock={clock} game={game} send={send} />
            )}
          </Modal>
        )}
      </div>
    </MotionConfig>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
