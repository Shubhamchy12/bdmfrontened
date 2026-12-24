import { StarFilled } from '@ant-design/icons';

export default function Stars({ value, size = 14 }) {
  return (
    <span style={{ whiteSpace: 'nowrap' }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <StarFilled key={n} style={{ fontSize: size, color: n <= value ? '#faad14' : '#d9d9d9' }} />
      ))}
    </span>
  );
}
