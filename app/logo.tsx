export default function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`brand ${className}`}>
      <img className="for-dark" src="/logo-dark.png" alt="BuildWise" />
      <img className="for-light" src="/logo-light.png" alt="BuildWise" />
    </span>
  );
}
