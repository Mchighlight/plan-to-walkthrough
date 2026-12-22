# watcher.rb: lets an agent run Ruby inside ONE long-lived SketchUp.
# Start SketchUp with this file as its Ruby startup script (sketchup/su.mjs launch does this).
# Every 3 s it loads any *.rb file dropped into the queue folder, renames it to .done first
# (so it never runs twice), and writes errors to <name>.done.err.
# Queue folder: SU_QUEUE environment variable, or work/su-queue next to this repo's sketchup/ folder.
# Local only: nothing here talks to the network.
module PlanToWalkthrough
  QUEUE = ENV['SU_QUEUE'] || File.expand_path('../work/su-queue', __dir__)
  Dir.mkdir(QUEUE) unless File.directory?(QUEUE)

  def self.beat
    File.write(File.join(QUEUE, 'watcher.alive'), Time.now.to_i.to_s)
  end

  beat
  @timer ||= UI.start_timer(3, true) do
    Dir.glob(File.join(QUEUE, '*.rb')).sort.each do |f|
      done = f.sub(/\.rb\z/, '.done')
      File.rename(f, done)
      begin
        load done
      rescue Exception => e # rubocop:disable Lint/RescueException -- report everything, keep the watcher alive
        File.write(done + '.err', "#{e.class}: #{e.message}\n#{(e.backtrace || []).first(6).join("\n")}\n")
      end
    end
    beat
  end
end
