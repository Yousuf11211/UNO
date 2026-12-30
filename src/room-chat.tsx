import { createContext, memo, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, MessageCircle, Send, X } from 'lucide-react'
import { Avatar } from './art'
import { chatHistoryLimit, chatLimit, type ChatMessage } from './chat'
import './room-chat.css'

type Props = { me: string; connection?: WebSocket; myTurn: boolean }
const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
const replies = [
  'GG!',
  'Nice play!',
  'You’re cooked!',
  'I’ve got a +2!',
  'Make it +4!',
  'Ouch!',
  'UNO reverse!',
  'Who invited the deck?',
  'I’m collecting cards.',
  'Trust me, I’m bluffing.',
]

export const BubbleContext = createContext<ReadonlyMap<string, ChatMessage> | undefined>(undefined)

export function PlayerAvatar({ player }: { player: { id: string; avatar: number } }) {
  const message = useContext(BubbleContext)?.get(player.id)
  const bubble = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = bubble.current
    if (!el) return
    const anchor = el.parentElement!
    const position = () => {
      const rect = anchor.getBoundingClientRect()
      const x = rect.left + rect.width / 2
      const width = el.offsetWidth
      const left = Math.max(6, Math.min(x - width / 2, innerWidth - width - 6))
      el.style.setProperty('--tail', x - left + 'px')
      el.classList.toggle('below', rect.top < el.offsetHeight + 14)
    }
    position()
    const observer = new ResizeObserver(position)
    observer.observe(el)
    window.addEventListener('resize', position)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', position)
    }
  }, [message])
  return (
    <div className="playerAvatar">
      <Avatar index={player.avatar} />
      {message && (
        <div className="chatCloud" key={message.id} ref={bubble} role="status">
          <p dir="auto">{message.text}</p>
        </div>
      )}
    </div>
  )
}

export const RoomChat = memo(function RoomChat({ me, connection, myTurn }: Props) {
  const [open, setOpen] = useState(false)
  const [more, setMore] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [read, setRead] = useState<number>()
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  const [sending, setSending] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const log = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLElement>(null)
  const follow = useRef(true)
  const latest = messages.at(-1)?.id ?? 0
  const unread = messages.filter((m) => m.sender !== me && m.id > (read ?? latest)).length

  useEffect(() => {
    if (!connection) return
    function receive({ data }: MessageEvent) {
      if (data === 'pong') return
      const { history, chat, chatError } = JSON.parse(data) as {
        history?: ChatMessage[]
        chat?: ChatMessage
        chatError?: string
      }
      if (history) {
        setMessages(history)
        setRead((previous) => previous ?? history.at(-1)?.id ?? 0)
        setReady(true)
      } else if (chat) {
        if (chat.sender === me) {
          follow.current = true
          setDraft((value) => (value.trim() === chat.text ? '' : value))
          setSending(false)
        }
        setMessages((old) => [...old, chat].slice(-chatHistoryLimit))
      } else if (chatError) {
        setSending(false)
        setError(chatError)
      }
    }
    connection.addEventListener('message', receive)
    connection.send(JSON.stringify({ type: 'chatHistory' }))
    return () => {
      connection.removeEventListener('message', receive)
      setReady(false)
      setSending(false)
    }
  }, [connection, me])

  useLayoutEffect(() => {
    if (!open) return
    follow.current = true
    const viewport = window.visualViewport
    function fit() {
      if (!panel.current || !viewport) return
      panel.current.style.setProperty('--visible', viewport.height + 'px')
      panel.current.style.setProperty('--offset', viewport.offsetTop + 'px')
    }
    fit()
    viewport?.addEventListener('resize', fit)
    viewport?.addEventListener('scroll', fit)
    if (matchMedia('(pointer: fine)').matches) input.current?.focus()
    return () => {
      viewport?.removeEventListener('resize', fit)
      viewport?.removeEventListener('scroll', fit)
    }
  }, [open])

  useLayoutEffect(() => {
    if (!open || !log.current) return
    setRead(latest)
    if (follow.current) log.current.scrollTop = log.current.scrollHeight
  }, [open, latest])

  const enabled = !!connection && ready && !sending
  function send(text: string) {
    if (!enabled || !text.trim() || connection.readyState !== WebSocket.OPEN) return
    setSending(true)
    setMore(false)
    setError('')
    connection.send(JSON.stringify({ type: 'chat', text: text.trim() }))
  }
  const quickReply = (text: string) => (
    <button type="button" key={text} disabled={!enabled} onClick={() => send(text)}>
      {text}
    </button>
  )

  return (
    <>
      <button
        className="control chatToggle"
        title="Room chat"
        aria-label="Room chat"
        aria-expanded={open}
        popoverTarget="room-chat"
      >
        <MessageCircle />
        {unread > 0 && <b aria-label={unread + ' unread messages'}>{unread}</b>}
      </button>
      <section
        ref={panel}
        id="room-chat"
        className="panel roomChat"
        aria-label="Room chat"
        popover="auto"
        onToggle={(event) => {
          setOpen(event.newState === 'open')
          setMore(false)
        }}
      >
        <div className="row chatHeading">
          <h2>Room chat</h2>
          {myTurn && <strong>Your turn</strong>}
          <button
            className="mini"
            aria-label="Close chat"
            popoverTarget="room-chat"
            popoverTargetAction="hide"
          >
            <X size={18} />
          </button>
        </div>
        <div
          className="chatLog"
          role="log"
          aria-label="Messages"
          ref={log}
          onScroll={({ currentTarget: el }) => {
            follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 32
          }}
        >
          {open && !messages.length && (
            <div className="chatEmpty">
              <MessageCircle size={36} />
              <b>Say hi to the room!</b>
              <p>Everyone playing here can see your messages.</p>
            </div>
          )}
          {open &&
            messages.map((message) => (
              <div key={message.id} className={'chatLine' + (message.sender === me ? ' own' : '')}>
                <Avatar index={message.avatar} />
                <div>
                  <div className="chatBy">
                    <bdi>{message.sender === me ? 'You' : message.name}</bdi>
                    <time>{time.format(message.sent)}</time>
                  </div>
                  <p dir="auto">{message.text}</p>
                </div>
              </div>
            ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            send(draft)
          }}
        >
          <div className="chatQuick">
            {replies.slice(0, 3).map(quickReply)}
            <button
              type="button"
              className="showReplies"
              aria-label="More quick replies"
              title="More quick replies"
              aria-expanded={more}
              onClick={() => setMore(!more)}
            >
              <ChevronDown size={18} />
            </button>
            {more && replies.slice(3).map(quickReply)}
          </div>
          {error && (
            <p className="chatError" role="alert">
              {error}
            </p>
          )}
          <div className="chatCompose">
            <input
              ref={input}
              className="field"
              aria-label="Chat message"
              placeholder={ready ? 'Message the room…' : 'Connecting…'}
              autoComplete="off"
              enterKeyHint="send"
              maxLength={chatLimit}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value)
                setError('')
              }}
            />
            <button
              className="btn primary"
              disabled={!enabled || !draft.trim()}
              aria-label="Send message"
            >
              <Send size={20} />
            </button>
          </div>
        </form>
      </section>
    </>
  )
})
