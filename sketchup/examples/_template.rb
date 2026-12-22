# Template for a queued SketchUp script. sketchup/su.mjs run replaces __LOG__ with a log path
# and waits until the log's last line is "done" (or a .err file appears).
#
# Rules that keep the model safe (see docs/lessons.md):
# - One start_operation ... commit_operation per script. On error, COMMIT what is there (or
#   undo by hand); never abort_operation inside the watcher: an abort can roll back the
#   changes of earlier scripts that are still in memory.
# - Be idempotent: build into a named group and erase that group first, so a re-run
#   replaces instead of duplicating.
# - Save after each step (model.save), and keep a dated backup before big edits.
log = File.open('__LOG__', 'w')
m = Sketchup.active_model
GROUP_NAME = 'example_group'
m.start_operation('example', true)
begin
  m.entities.grep(Sketchup::Group).select { |g| g.name == GROUP_NAME }.each(&:erase!)
  g = m.entities.add_group
  g.name = GROUP_NAME
  face = g.entities.add_face([0, 0, 0], [1.m, 0, 0], [1.m, 1.m, 0], [0, 1.m, 0])
  face.pushpull(-0.5.m)
  log.puts "built #{GROUP_NAME}: #{g.entities.grep(Sketchup::Face).size} faces"
rescue StandardError => e
  log.puts "ERROR #{e.class}: #{e.message}"
ensure
  m.commit_operation
end
m.save if m.path != '' && m.modified?
log.puts 'done'
log.close
