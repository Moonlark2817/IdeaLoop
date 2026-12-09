import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  createProject,
  getProject,
  updateProject,
  safeUrl,
  getAvailableProjectTags,
  getAvailableSkills,
  addProjectTag,
  addCatalogSkill,
  getProjectTags,
  saveProjectTags,
  type ProjectTag,
  type ProjectSkill
} from "../api";
import { useAuth } from "../auth";
import type { ProjectInput } from "../types";

export default function ProjectForm() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const editing = Boolean(id);
  const { user } = useAuth();
  const [canEdit, setCanEdit] = useState(!id);

  const [form, setForm] = useState<ProjectInput>({
    title: "",
    description: "",
    project_url: "",
    is_seeking_collaborators: false
  });

  const [loading, setLoading] = useState(editing);
  const [saving, setSaving] = useState(false);
  const [createdProjectId, setCreatedProjectId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const [availableTags, setAvailableTags] = useState<ProjectTag[]>([]);
  const [availableSkills, setAvailableSkills] = useState<ProjectSkill[]>([]);

  const [selectedTagIds, setSelectedTagIds] = useState<number[]>([]);
  const [selectedSkillIds, setSelectedSkillIds] = useState<number[]>([]);

  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState("");
  const [adding, setAdding] = useState<"tag" | "skill" | null>(null);
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState("");
  const [addError, setAddError] = useState("");
  const [addPending, setAddPending] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    setCatalogLoading(true);
    setCatalogError("");

    Promise.all([
      getAvailableProjectTags(controller.signal),
      getAvailableSkills(controller.signal)
    ])
      .then(([tagData, skillData]) => {
        if (controller.signal.aborted) return;

        setAvailableTags(tagData.tags);
        setAvailableSkills(skillData.skills);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;

        setCatalogError(
          err instanceof Error
            ? err.message
            : "Unable to load tags and skills."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setCatalogLoading(false);
        }
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!id) return;

    const controller = new AbortController();

    setLoading(true);
    setError("");
    setCanEdit(false);

    Promise.all([
      getProject(id, controller.signal),
      getProjectTags(id, controller.signal)
    ])
      .then(([project, associations]) => {
        if (controller.signal.aborted) return;

        if (project.user_id !== user?.id) {
          throw new Error("You can only edit your own projects.");
        }

        setSelectedTagIds(associations.tags.map(tag => tag.id));
        setSelectedSkillIds(associations.skills.map(skill => skill.id));

        setCanEdit(true);
        setForm({
          title: project.title,
          description: project.description,
          project_url: project.project_url || "",
          is_seeking_collaborators: project.is_seeking_collaborators
        });
      })
      .catch(err => {
        if (!controller.signal.aborted && err.name !== "AbortError") {
          setError(err.message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [id, user?.id]);

  function toggleSelection(
    id: number,
    selectedIds: number[],
    setSelectedIds: React.Dispatch<React.SetStateAction<number[]>>
  ) {
    setSelectedIds(
      selectedIds.includes(id)
        ? selectedIds.filter(selectedId => selectedId !== id)
        : [...selectedIds, id]
    );
  }

  function handleChange(
    event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) {
    const { name, value, type } = event.target;

    if (type === "checkbox") {
      const checkbox = event.target as HTMLInputElement;

      setForm(previous => ({
        ...previous,
        [name]: checkbox.checked
      }));

      return;
    }

    setForm(previous => ({
      ...previous,
      [name]: value
    }));
  }

  function openCatalogEntry(kind: "tag" | "skill") {
    setAdding(kind);
    setNewName("");
    setNewCategory("");
    setAddError("");
  }

  async function saveCatalogEntry() {
    const name = newName.trim();
    if (!adding || !name || addPending) return;
    const selected = adding === "tag" ? selectedTagIds : selectedSkillIds;
    if (selected.length >= 100) {
      setAddError("Deselect an option before adding another.");
      return;
    }
    setAddPending(true);
    setAddError("");
    try {
      if (adding === "tag") {
        const { tag } = await addProjectTag(name);
        setAvailableTags(current => current.some(item => item.id === tag.id) ? current : [...current, tag]);
        setSelectedTagIds(current => current.includes(tag.id) ? current : [...current, tag.id]);
      } else {
        const { skill } = await addCatalogSkill(name, newCategory.trim() || "General");
        setAvailableSkills(current => current.some(item => item.id === skill.id) ? current : [...current, skill]);
        setSelectedSkillIds(current => current.includes(skill.id) ? current : [...current, skill.id]);
      }
      setAdding(null);
    } catch (error) {
      setAddError(error instanceof Error ? error.message : "Unable to add this option.");
    } finally {
      setAddPending(false);
    }
  }

  function renderCatalogEntry(kind: "tag" | "skill") {
    const label = kind === "tag" ? "Tag" : "Skill";
    if (adding !== kind) {
      return <button type="button" disabled={addPending || saving}
        onClick={() => openCatalogEntry(kind)}>+ Add {kind}</button>;
    }
    return (
      <div onKeyDown={event => {
        if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
          event.preventDefault();
          void saveCatalogEntry();
        }
      }}>
        <label>{label} name
          <input value={newName} maxLength={50} disabled={addPending}
            onChange={event => setNewName(event.target.value)} />
        </label>
        {kind === "skill" && <label>Skill category (optional)
          <input value={newCategory} maxLength={50} disabled={addPending}
            onChange={event => setNewCategory(event.target.value)} />
        </label>}
        <button type="button" disabled={!newName.trim() || addPending}
          onClick={() => void saveCatalogEntry()}>{addPending ? "Adding…" : `Save ${kind}`}</button>
        <button type="button" disabled={addPending} onClick={() => setAdding(null)}>Cancel</button>
        {addError && <p role="alert" className="error-message">{addError}</p>}
      </div>
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (saving || addPending || adding || !canEdit || catalogLoading || catalogError) return;

    setError("");

    if (selectedTagIds.length > 100) {
      setError("You can select at most 100 project tags.");
      return;
    }

    if (selectedSkillIds.length > 100) {
      setError("You can select at most 100 project skills.");
      return;
    }

    const title = form.title.trim();
    const description = form.description.trim();
    const projectUrl = (form.project_url ?? "").trim();

    if (!title || !description) {
      setError("Please enter a project title and description.");
      return;
    }

    if (title.length > 150) {
      setError("Project titles cannot exceed 150 characters.");
      return;
    }

    if (projectUrl && !safeUrl(projectUrl)) {
      setError(
        "Use an HTTP(S) URL without credentials, at most 512 characters."
      );
      return;
    }

    try {
      setSaving(true);

      const projectData: ProjectInput = {
        title,
        description,
        project_url: projectUrl || null,
        is_seeking_collaborators: form.is_seeking_collaborators
      };

      let projectId: string;

      if (editing && id) {
        const updated = await updateProject(id, projectData);
        projectId = String(updated.id);
      } else if (createdProjectId) {
        await updateProject(createdProjectId, projectData);
        projectId = createdProjectId;
      } else {
        const created = await createProject(projectData);
        projectId = String(created.id);
        setCreatedProjectId(projectId);
      }

      try {
        await saveProjectTags(
          projectId,
          selectedTagIds,
          selectedSkillIds
        );
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Please try again.";

        throw new Error(
          `Your project was saved, but its tags and skills could not be saved. Retry to update the existing project. ${message}`
        );
      }

      navigate(`/projects/${projectId}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to save project."
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="page-container">
        <p role="status">Loading project...</p>
      </main>
    );
  }

  if (!canEdit) {
    return (
      <main className="page-container">
        <p role="alert" className="error-message">
          {error || "Project unavailable."}
        </p>
        <Link to="/projects">Back to projects</Link>
      </main>
    );
  }

  return (
    <main className="page-container form-page">
      <Link to="/projects" className="back-link">
        ← Back to Projects
      </Link>

      <section className="form-card">
        <p className="eyebrow">
          {editing ? "Update your work" : "Share your work"}
        </p>

        <h1>{editing ? "Edit Project" : "Create a Project"}</h1>

        <p className="subtitle">
          {editing
            ? "Update your project information."
            : "Tell the community what you are working on."}
        </p>

        {error && (
          <p role="alert" className="error-message">
            {error}
          </p>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="title">Project Title *</label>
            <input
              id="title"
              name="title"
              type="text"
              placeholder="Enter your project title"
              value={form.title}
              onChange={handleChange}
              maxLength={150}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="description">Description *</label>
            <textarea
              id="description"
              name="description"
              placeholder="Describe your project, what you're building, and what makes it interesting..."
              value={form.description}
              onChange={handleChange}
              rows={7}
              required
            />

            <span className="character-count">
              {form.description.length} characters
            </span>
          </div>

          <div className="form-group">
            <label htmlFor="project_url">Project URL</label>
            <input
              id="project_url"
              name="project_url"
              type="url"
              maxLength={512}
              placeholder="https://example.com"
              value={form.project_url || ""}
              onChange={handleChange}
            />
          </div>

          <fieldset className="form-group">
            <legend>Project Tags</legend>
            {!catalogLoading && !catalogError && renderCatalogEntry("tag")}
            <p className="subtitle">
              Select tags that describe your project.
            </p>

            {catalogLoading && <p role="status">Loading tags...</p>}

            {catalogError && (
              <p role="alert" className="error-message">
                {catalogError}
              </p>
            )}

            {!catalogLoading && !catalogError && (
              availableTags.length === 0 ? (
                <p>No project tags are available yet.</p>
              ) : (
                <div className="selection-list">
                  {availableTags.map(tag => (
                    <label key={tag.id} className="checkbox-group">
                      <input
                        type="checkbox"
                        checked={selectedTagIds.includes(tag.id)}
                        onChange={() =>
                          toggleSelection(
                            tag.id,
                            selectedTagIds,
                            setSelectedTagIds
                          )
                        }
                      />
                      <span>{tag.name}</span>
                    </label>
                  ))}
                </div>
              )
            )}
          </fieldset>

          <fieldset className="form-group">
            <legend>Project Skills</legend>
            {!catalogLoading && !catalogError && renderCatalogEntry("skill")}
            <p className="subtitle">
              Select skills relevant to your project.
            </p>

            {!catalogLoading && !catalogError && (
              availableSkills.length === 0 ? (
                <p>No skills are available yet.</p>
              ) : (
                <div className="selection-list">
                  {availableSkills.map(skill => (
                    <label key={skill.id} className="checkbox-group">
                      <input
                        type="checkbox"
                        checked={selectedSkillIds.includes(skill.id)}
                        onChange={() =>
                          toggleSelection(
                            skill.id,
                            selectedSkillIds,
                            setSelectedSkillIds
                          )
                        }
                      />
                      <span>
                        {skill.name}
                        {skill.category ? ` (${skill.category})` : ""}
                      </span>
                    </label>
                  ))}
                </div>
              )
            )}
          </fieldset>

          <label className="checkbox-group">
            <input
              type="checkbox"
              name="is_seeking_collaborators"
              checked={form.is_seeking_collaborators}
              onChange={handleChange}
            />
            <span>
              I am looking for collaborators to help with this project.
            </span>
          </label>

          <div className="form-actions">
            <button
              type="submit"
              className="primary-button"
              disabled={
                saving || addPending || Boolean(adding) || catalogLoading || Boolean(catalogError)
              }
            >
              {saving
                ? "Saving..."
                : createdProjectId
                  ? "Retry Saving Project"
                  : editing
                    ? "Save Changes"
                    : "Create Project"}
            </button>

            <Link to="/projects" className="secondary-button">
              Cancel
            </Link>
          </div>
        </form>
      </section>
    </main>
  );
}
