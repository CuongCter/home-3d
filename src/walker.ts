import { create } from 'zustand'

/** Người đang đi dạo: vị trí bàn chân (mm, cao độ tính từ sàn tầng dưới cùng) và hướng nhìn (radian). */
export interface Walker {
  x: number
  y: number
  z: number
  /** 0 là nhìn về cạnh trên bản vẽ, tăng theo chiều kim đồng hồ. */
  yaw: number
  /** Ngẩng lên là dương. */
  pitch: number
}

/** Để riêng khỏi kho chính vì vị trí đổi ở mỗi khung hình. */
export const useWalker = create<Walker>()(() => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }))
