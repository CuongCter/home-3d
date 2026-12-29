import { parseProject } from '../persist'
import { isEmptyProject } from '../model/storeys'
import { useStore } from '../store'
import type { Project } from '../model/types'

const MAX_FILE = 20_000_000

/** Tên tệp không dấu để gửi qua ứng dụng nào cũng mở được. */
export const fileName = (name: string, suffix: string) => {
  const plain = name.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
  return `${plain.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'ban-ve'}${suffix}`
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function saveProjectFile(project: Project = useStore.getState().base ?? useStore.getState().project) {
  download(new Blob([JSON.stringify(project)], { type: 'application/json' }), fileName(project.name, '.home3d.json'))
}

export async function openProjectFile(file: File) {
  try {
    if (file.size > MAX_FILE) throw new Error('Tệp quá lớn')
    const project = parseProject(JSON.parse(await file.text()))
    const { project: current, replaceProject } = useStore.getState()
    const replaced = !isEmptyProject(current)
    replaceProject(project)
    useStore.setState({ notice: replaced ? { kind: 'info', text: `Đã mở “${project.name}”. Bấm Hoàn tác nếu muốn quay lại bản vẽ trước đó.` } : null })
  } catch {
    useStore.setState({ notice: { kind: 'error', text: `Không mở được “${file.name}”. Hãy chọn tệp .home3d.json do ứng dụng này lưu ra.` } })
  }
}

export function pickProjectFile() {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.json,application/json'
  input.onchange = () => input.files?.[0] && void openProjectFile(input.files[0])
  input.click()
}
