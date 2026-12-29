import { useGuide } from '../guide'
import { closeDialog, Dialog } from './Dialog'

const SECTIONS: { title: string; rows: [string, string][] }[] = [
  {
    title: 'Chỉnh sửa và công cụ',
    rows: [['E', 'Bật hoặc tắt chỉnh sửa'], ['V', 'Chọn và kéo'], ['W', 'Vẽ tường'], ['D', 'Cửa đi'], ['S', 'Cửa sổ'], ['N', 'Nội thất']],
  },
  {
    title: 'Khi vẽ tường',
    rows: [
      ['3600 rồi Enter', 'Đặt chiều dài chính xác (gõ 3.6m cũng được)'],
      ['Giữ Shift', 'Khóa ngang dọc'],
      ['Giữ Alt', 'Tắt bắt dính'],
      ['Esc', 'Dừng vẽ'],
    ],
  },
  {
    title: 'Khi bày nội thất',
    rows: [
      ['R', 'Xoay 90°, thêm Shift để xoay 15°'],
      ['Mũi tên', 'Dời 50 mm, thêm Shift để dời 10 mm'],
      ['Ctrl + D', 'Nhân đôi'],
      ['Delete', 'Xóa món, cửa hoặc tường đang chọn'],
    ],
  },
  {
    title: 'Di chuyển khung nhìn',
    rows: [
      ['Lăn chuột', 'Phóng to, thu nhỏ'],
      ['Giữ phím cách rồi kéo', 'Dời mặt bằng'],
      ['Kéo trong khung 3D', 'Xoay quanh nhà, chuột phải để dời'],
      ['F', 'Đưa cả căn nhà vào giữa khung'],
      ['Page Up, Page Down', 'Lên hoặc xuống một tầng'],
    ],
  },
  {
    title: 'Khi đi dạo trong nhà',
    rows: [
      ['W A S D', 'Bước đi, giữ Shift để đi nhanh'],
      ['Kéo chuột', 'Nhìn quanh, hoặc dùng mũi tên trái phải'],
      ['Esc', 'Ra khỏi nhà'],
    ],
  },
  {
    title: 'Bản vẽ',
    rows: [
      ['Ctrl + Z', 'Hoàn tác, thêm Shift để làm lại'],
      ['Ctrl + S', 'Lưu tệp về máy'],
      ['Ctrl + P', 'Xuất ảnh hoặc in'],
      ['?', 'Mở bảng này'],
    ],
  },
]

export function HelpDialog() {
  return (
    <Dialog title="Phím tắt và thao tác" className="help">
      <div className="help-sections">
        {SECTIONS.map((s) => (
          <section key={s.title}>
            <h3>{s.title}</h3>
            <dl>
              {s.rows.map(([keys, text]) => (
                <div key={keys}><dt>{keys}</dt><dd>{text}</dd></div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <footer>
        <p>Bản vẽ tự lưu trên trình duyệt này. Muốn chuyển sang máy khác hoặc giữ thêm một bản, hãy lưu tệp về máy.</p>
        <button
          className="button"
          onClick={() => {
            useGuide.setState({ done: [], hidden: false })
            closeDialog()
          }}
        >
          Xem lại các bước đầu
        </button>
      </footer>
    </Dialog>
  )
}
