import { Skeleton } from "@/components/ui/Skeleton";
import { Switch } from "@/components/ui/Switch";
import useInfinityLoading from "@/hooks/useInfinityLoading";
import { cn } from "@/lib/utils";
import { useGetSkills, type SkillPublic } from "@/services/useGetSkills";
import { useSkillSelection } from "@/hooks/useSkillSelection";
import { useMcpAutoMode } from "@/hooks/useMcpServerSelection";

// GET /skills, the body of the Skills accordion. The switch writes the
// `skills` key (utilities/skills.ts). useSendRequest reads that key for the
// agentic body. A disabled row stays visible and its switch does not change.
// The row shows the description only. The server keeps a conversation's
// skills from its first turn, so a change here applies to the next new
// conversation.
export const SkillsList = () => {
  const {
    data,
    isLoading,
    isError,
    isFetchingNextPage,
    fetchNextPage,
    hasNextPage,
  } = useGetSkills();
  const [endRef] = useInfinityLoading({
    fetchFunction: fetchNextPage,
    dependencies: [hasNextPage],
  });
  // Shared with the toolkits browser, so a switch flipped there shows here.
  const { isSelected, toggle: toggleSkill } = useSkillSelection();
  // Auto (toolkits browser): the agent gets every skill, the switches are greyed out.
  const { auto } = useMcpAutoMode();
  const skills = data?.pages.flatMap((page) => page.data) ?? [];

  return (
    <section
      className="flex w-full min-w-0 flex-col gap-4"
      data-testid="skills-section"
    >
      {isError ? (
        <p className="text-sm text-natural-200">Could not load the skills</p>
      ) : isLoading ? (
        <div className="flex flex-col gap-8">
          <Skeleton className="w-full h-6" />
          <Skeleton className="w-full h-6" />
          <Skeleton className="w-full h-6" />
        </div>
      ) : skills.length === 0 ? (
        <p className="text-sm text-natural-200">No skills found</p>
      ) : (
        <div className="flex w-full min-w-0 flex-col gap-8">
          {skills.map((skill) => (
            <SkillRow
              key={skill.id ?? skill.name}
              skill={skill}
              selected={auto ? skill.enabled : isSelected(skill.name)}
              auto={auto}
              onToggle={() => toggleSkill(skill.name)}
            />
          ))}
          {hasNextPage && <div ref={endRef} />}
          {isFetchingNextPage && <Skeleton className="w-full h-6" />}
        </div>
      )}
    </section>
  );
};

type SkillRowProps = {
  skill: SkillPublic;
  selected: boolean;
  auto: boolean;
  onToggle: () => void;
};

const SkillRow = ({ skill, selected, auto, onToggle }: SkillRowProps) => {
  const selectable = skill.enabled && !auto;

  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-4",
        !selectable && "opacity-50",
      )}
      data-testid="skill-item"
      data-skill-enabled={selectable ? "true" : "false"}
    >
      <div className="flex min-w-0 items-center gap-2">
        <Switch
          checked={selected}
          disabled={!selectable}
          onCheckedChange={() => {
            if (!selectable) return;
            onToggle();
          }}
        />
        <span
          data-testid="skill-name"
          className="min-w-0 break-words leading-none 3xl:text-3xl font-semibold text-natural-50"
        >
          {skill.name}
        </span>
      </div>
      {skill.description && (
        <p className="break-words text-xs 3xl:text-xl text-natural-200">
          {skill.description}
        </p>
      )}
    </div>
  );
};
