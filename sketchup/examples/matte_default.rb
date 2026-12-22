# Gives every face that has no material (front or back) a matte white material.
# Why: renderers give unpainted faces a glossy default that mirrors nearby objects and
# shows up as streaks or ghost reflections. Runs inside groups and components too.
log = File.open('__LOG__', 'w')
m = Sketchup.active_model
NAME = 'Matte Default'
mat = m.materials[NAME] || m.materials.add(NAME)
mat.color = Sketchup::Color.new(235, 235, 230)
count = 0
seen = {}
paint = lambda do |ents|
  ents.each do |e|
    case e
    when Sketchup::Face
      if e.material.nil?
        e.material = mat
        count += 1
      end
      e.back_material = mat if e.back_material.nil?
    when Sketchup::Group
      paint.call(e.entities)
    when Sketchup::ComponentInstance
      d = e.definition
      next if seen[d]
      seen[d] = true
      paint.call(d.entities)
    end
  end
end
m.start_operation('matte default', true)
begin
  paint.call(m.entities)
ensure
  m.commit_operation
end
log.puts "painted #{count} faces with '#{NAME}'"
log.puts 'done'
log.close
