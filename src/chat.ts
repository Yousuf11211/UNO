export const chatLimit = 200
export const chatHistoryLimit = 50

export type ChatMessage = {
  id: number
  sender: string
  name: string
  avatar: number
  text: string
  sent: number
}
