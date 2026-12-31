import { Vector3, Vector4 } from 'three'

/** Đồng hồ và sức gió dùng chung cho mọi thứ chuyển động trong cảnh; truyền thẳng vào shader. */
export const time = { value: 0 }
/** 1 là ban ngày, 0 là đêm. */
export const daylight = { value: 1 }
export const wind = { value: 1 }
/** Mắt nhìn, rồi điểm đang ngắm kèm bán kính căn nhà ở thành phần thứ tư (0 là đang đi dạo). */
export const eye = { value: new Vector3() }
export const aim = { value: new Vector4() }
