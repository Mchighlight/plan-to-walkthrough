# Builds a pleated curtain panel (real folds, not a flat board) as a named group.
# Edit the numbers: position of the panel's bottom-left corner, width, height, folds, depth.
# Flat "board" drapes look fake in renders; folds catch light and read as fabric.
log = File.open('__LOG__', 'w')
m = Sketchup.active_model
NAME = 'drape_panel_1'
ORIGIN = [0.m, 0.m, 0.05.m] # x, y, z of the bottom-left corner
WIDTH = 0.6.m
HEIGHT = 2.4.m
FOLDS = 7
DEPTH = 0.06.m # fold depth
YAW_DEG = 0 # rotation about the vertical axis
FABRIC = 'Linen Drape'
m.start_operation('drape panel', true)
begin
  m.entities.grep(Sketchup::Group).select { |g| g.name == NAME }.each(&:erase!)
  mat = m.materials[FABRIC] || m.materials.add(FABRIC)
  mat.color = Sketchup::Color.new(232, 226, 214) if mat.texture.nil?
  g = m.entities.add_group
  g.name = NAME
  # Zigzag along x (width), depth along y; one vertical strip per fold half.
  steps = FOLDS * 2
  pts = (0..steps).map { |i| [WIDTH * i / steps, (i.odd? ? DEPTH : 0), 0] }
  (0...steps).each do |i|
    a, b = pts[i], pts[i + 1]
    f = g.entities.add_face(a, b, [b[0], b[1], HEIGHT], [a[0], a[1], HEIGHT])
    f.material = mat
    f.back_material = mat
  end
  tr = Geom::Transformation.new(ORIGIN) * Geom::Transformation.rotation(ORIGIN, Z_AXIS, YAW_DEG.degrees)
  g.transform!(tr)
  log.puts "built #{NAME}: #{steps} strips"
ensure
  m.commit_operation
end
log.puts 'done'
log.close
