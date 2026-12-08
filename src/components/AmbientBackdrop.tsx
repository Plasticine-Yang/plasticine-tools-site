/**
 * Restrained luminous ambient backdrop behind Liquid Glass controls.
 * Gives WebGL2 GlassTabs, GlassButton and GlassInput subtle optical refraction
 * without distracting from the workspace content.
 */
export default function AmbientBackdrop() {
  return (
    <div aria-hidden="true" className="pd-ambient">
      <div className="pd-ambient-orb pd-ambient-orb-1" />
      <div className="pd-ambient-orb pd-ambient-orb-2" />
      <div className="pd-ambient-orb pd-ambient-orb-3" />
    </div>
  )
}
