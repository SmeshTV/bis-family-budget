"""
Generates the diagrams the defence needs:
  docs/img/erd.png           entity-relationship diagram (9 entities, keys, cardinalities)
  docs/img/use_cases.png     use-case diagram (4 actors, 9 use cases)
  docs/img/architecture.png  component and data-flow diagram

    python docs/diagrams.py
"""
import os
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, Ellipse, Rectangle, FancyArrowPatch, Polygon

HERE = os.path.dirname(os.path.abspath(__file__))
IMG = os.path.join(HERE, "img")
os.makedirs(IMG, exist_ok=True)

INK = "#0f172a"
MUTED = "#64748b"
HEAD = "#1d4ed8"
BOX = "#ffffff"
BRIDGE = "#7c3aed"
LINE = "#334155"


def entity(ax, x, y, w, title, rows, color=HEAD, hrow=0.30, hhead=0.42):
    """Draws a table box: coloured header plus one line per attribute."""
    h = hhead + hrow * len(rows)
    ax.add_patch(FancyBboxPatch((x, y - h), w, h, boxstyle="round,pad=0.01,rounding_size=0.03",
                                linewidth=1.6, edgecolor=color, facecolor=BOX, zorder=3))
    ax.add_patch(Rectangle((x, y - hhead), w, hhead, facecolor=color, edgecolor=color, zorder=4))
    ax.text(x + w / 2, y - hhead / 2, title, ha="center", va="center", color="white",
            fontsize=10.5, fontweight="bold", zorder=5)
    for i, r in enumerate(rows):
        yy = y - hhead - hrow * (i + 0.5)
        label, kind = r
        prefix = {"pk": "PK ", "fk": "FK ", "pk/fk": "PK/FK ", "": ""}[kind]
        style = "bold" if kind else "normal"
        ax.text(x + 0.06, yy, f"{prefix}{label}", ha="left", va="center", fontsize=8.6,
                color=INK, fontweight=style, family="DejaVu Sans")
        if kind:
            ax.text(x + w - 0.06, yy, kind.upper(), ha="right", va="center", fontsize=7.4,
                    color=color, fontweight="bold")
        if i < len(rows) - 1:
            ax.plot([x + 0.03, x + w - 0.03], [y - hhead - hrow * (i + 1)] * 2,
                    color="#e2e8f0", lw=0.8, zorder=4)
    return (x, y, w, h)


def connect(ax, a, b, a_side, b_side, label_from, label_to, style="-"):
    ax_x, ax_y, ax_w, ax_h = a
    bx_x, by_y, bx_w, by_h = b
    pa = (ax_x + ax_w, ax_y - ax_h / 2) if a_side == "right" else (ax_x, ax_y - ax_h / 2)
    pb = (bx_x + bx_w, by_y - by_h / 2) if b_side == "right" else (bx_x, by_y - by_h / 2)
    if a_side == "bottom":
        pa = (ax_x + ax_w / 2, ax_y - ax_h)
    if b_side == "top":
        pb = (bx_x + bx_w / 2, by_y)
    ax.add_patch(FancyArrowPatch(pa, pb, arrowstyle="-", color=LINE, lw=1.4, linestyle=style, zorder=1))
    ax.text(pa[0] + (pb[0] - pa[0]) * 0.18, pa[1] + (pb[1] - pa[1]) * 0.18, label_from,
            fontsize=9, color="#b91c1c", fontweight="bold", ha="center", va="center",
            bbox=dict(boxstyle="round,pad=0.12", fc="white", ec="none"))
    ax.text(pa[0] + (pb[0] - pa[0]) * 0.82, pa[1] + (pb[1] - pa[1]) * 0.82, label_to,
            fontsize=9, color="#b91c1c", fontweight="bold", ha="center", va="center",
            bbox=dict(boxstyle="round,pad=0.12", fc="white", ec="none"))


# ------------------------------------------------------------------------ ERD
def erd():
    fig, ax = plt.subplots(figsize=(15.6, 10.6), dpi=170)
    ax.set_xlim(0, 15.2)
    ax.set_ylim(0, 10.7)
    ax.axis("off")
    fig.patch.set_facecolor("#f8fafc")

    ax.text(0.25, 10.45, "Family Budget Tracker - entity relationship diagram", fontsize=15.5,
            fontweight="bold", color=INK)
    ax.text(0.25, 10.1, "9 tables, primary and foreign keys, 1:1 and 1:M links, one M:N resolved by a bridge table",
            fontsize=10.5, color=MUTED)

    def box(x, top, w, title, rows, color=HEAD):
        return entity(ax, x, top, w, title, rows, color=color)

    # families sits alone on top; the four tiers below are routed with orthogonal wires.
    families = box(6.35, 9.75, 2.4, "families",
                   [("id", "pk"), ("name", ""), ("currency", ""), ("created_at", "")])
    users = box(0.5, 6.9, 2.3, "users",
                [("id", "pk"), ("family_id", "fk"), ("full_name", ""), ("email", ""), ("role", "")])
    cats = box(3.4, 6.9, 2.4, "categories",
               [("id", "pk"), ("family_id", "fk"), ("name", ""), ("type", ""), ("color", ""), ("is_active", "")])
    accounts = box(6.3, 6.9, 2.3, "accounts",
                   [("id", "pk"), ("family_id", "fk"), ("name", ""), ("type", ""), ("balance", "")])
    budgets = box(9.2, 6.9, 2.3, "budgets",
                  [("id", "pk"), ("family_id", "fk"), ("category_id", "fk"), ("period", ""), ("limit_amount", "")])
    tags = box(12.1, 6.9, 2.0, "tags", [("id", "pk"), ("family_id", "fk"), ("label", "")])
    prefs = box(0.5, 4.3, 2.3, "user_preferences",
                [("user_id", "pk/fk"), ("language", ""), ("monthly_reminder_day", "")])
    tx = box(3.4, 4.0, 2.4, "transactions",
             [("id", "pk"), ("family_id", "fk"), ("category_id", "fk"), ("account_id", "fk"), ("created_by", "fk"),
              ("type", ""), ("amount", ""), ("tx_date", ""), ("recurrence", "")])
    bridge = box(9.2, 4.0, 2.3, "transaction_tags",
                 [("transaction_id", "pk/fk"), ("tag_id", "pk/fk")], color=BRIDGE)

    def cx(b):
        return b[0] + b[2] / 2

    def wire(pts, color=LINE):
        ax.plot([p[0] for p in pts], [p[1] for p in pts], color=color, lw=1.4, zorder=1,
                solid_capstyle="round")

    def tag(x, y, text, color="#b91c1c", size=10):
        ax.text(x, y, text, fontsize=size, color=color, fontweight="bold", ha="center", va="center",
                bbox=dict(boxstyle="round,pad=0.11", fc="#f8fafc", ec="none"), zorder=6)

    # families 1:M every family-scoped table: one stem, one bus, one drop per table.
    bus = 7.55
    wire([(cx(accounts), families[1] - families[3]), (cx(accounts), bus)])
    wire([(cx(users), bus), (cx(tags), bus)])
    for b in (users, cats, budgets, tags):
        wire([(cx(b), bus), (cx(b), b[1])])
        tag(cx(b), 7.2, "1 : M", size=9.5)
    tag(cx(accounts), 7.2, "1 : M", size=9.5)

    # users 1:1 user_preferences (the primary key is also the foreign key)
    wire([(cx(users), users[1] - users[3]), (cx(prefs), prefs[1])])
    tag(cx(users), 4.78, "1")
    tag(cx(prefs), 4.42, "1")

    # categories 1:M transactions
    wire([(cx(cats), cats[1] - cats[3]), (cx(tx), tx[1])])
    tag(cx(cats), 4.5, "1")
    tag(cx(tx), 4.18, "M")

    # accounts 1:M transactions
    wire([(cx(accounts), accounts[1] - accounts[3]), (cx(accounts), 3.3), (tx[0] + tx[2], 3.3)])
    tag(cx(accounts), 4.95, "1")
    tag(6.15, 3.3, "M")

    # users 1:M transactions, through the created_by foreign key, left channel
    wire([(users[0], 5.9), (0.22, 5.9), (0.22, 2.4), (tx[0], 2.4)])
    tag(0.4, 5.9, "1")
    tag(3.12, 2.4, "M")
    ax.text(1.7, 2.05, "created_by", fontsize=8.4, color=MUTED, style="italic", ha="center")

    # categories 1:M budgets, through the channel between the two rows
    wire([(5.5, cats[1] - cats[3]), (5.5, 4.5), (9.4, 4.5), (9.4, budgets[1] - budgets[3])], color="#475569")
    tag(5.85, 4.5, "1")
    tag(9.4, 4.72, "M")

    # transactions M:N tags, resolved by the bridge table
    wire([(tx[0] + tx[2], 2.6), (9.6, 2.6), (9.6, bridge[1] - bridge[3])])
    tag(6.5, 2.6, "1")
    tag(9.05, 2.6, "M")
    wire([(cx(tags), tags[1] - tags[3]), (cx(tags), 3.5), (bridge[0] + bridge[2], 3.5)])
    tag(cx(tags), 5.35, "1")
    tag(12.2, 3.5, "M")
    ax.text(11.8, 2.66, "M : N resolved by the bridge table", fontsize=8.6, color=BRIDGE,
            fontweight="bold", ha="center")

    ax.add_patch(FancyBboxPatch((6.1, 0.35), 3.6, 1.5, boxstyle="round,pad=0.05,rounding_size=0.05",
                                linewidth=1.2, edgecolor="#cbd5e1", facecolor="#eef2ff", zorder=2))
    ax.text(6.3, 1.66, "Keys", fontsize=10, fontweight="bold", color=INK)
    ax.text(6.3, 1.38, "PK  primary key, unique per row\nFK  foreign key pointing to another table\n1:1 user_preferences.user_id is both",
            fontsize=8.6, color="#1e293b", va="top")

    ax.add_patch(FancyBboxPatch((10.1, 0.35), 4.6, 1.5, boxstyle="round,pad=0.05,rounding_size=0.05",
                                linewidth=1.2, edgecolor="#cbd5e1", facecolor="#fff7ed", zorder=2))
    ax.text(10.3, 1.66, "Rules the database itself enforces", fontsize=10, fontweight="bold", color=INK)
    ax.text(10.3, 1.38,
            "amount > 0 and <= 100 000 000, category.type = transaction.type\n"
            "unique email, one owner per family, unique (family, name, type)\n"
            "ON DELETE RESTRICT on category, account, author; balance trigger",
            fontsize=8.6, color="#1e293b", va="top")

    fig.savefig(os.path.join(IMG, "erd.png"), bbox_inches="tight", facecolor=fig.get_facecolor())
    plt.close(fig)


# ------------------------------------------------------------------- use case
def use_cases():
    fig, ax = plt.subplots(figsize=(12.6, 8.6), dpi=170)
    ax.set_xlim(0, 12.6)
    ax.set_ylim(0, 8.6)
    ax.axis("off")
    fig.patch.set_facecolor("#f8fafc")

    ax.text(0.2, 8.35, "Family Budget Tracker - use-case diagram", fontsize=15, fontweight="bold", color=INK)
    ax.text(0.2, 8.02, "4 role actors, 13 use cases, nested roles Viewer < Member < Admin < Owner, external Supabase Auth and PostgreSQL steps",
            fontsize=10, color=MUTED)

    ax.add_patch(Rectangle((3.6, 0.25), 5.2, 7.35, facecolor="#ffffff", edgecolor="#cbd5e1", lw=1.4))
    ax.text(6.2, 7.42, "System: Family Budget Tracker", ha="center", fontsize=10.5, fontweight="bold", color=HEAD)

    # Each use case is drawn on the least capable role that can perform it; every
    # stronger role inherits it through the generalisation arrows on the left.
    cases = [
        ("Sign in and pick a role", 7.00, "Viewer"),
        ("Switch interface language", 6.46, "Viewer"),
        ("Search movements, categories, tags", 5.92, "Viewer"),
        ("Read reports and personal statistics", 5.38, "Viewer"),
        ("Receive an overspend warning", 4.84, "Member"),
        ("Record income or expense (one line)", 4.30, "Member"),
        ("Edit or delete own movement", 3.76, "Member"),
        ("Import a bank statement (CSV/XLSX)", 3.22, "Member"),
        ("Set limits, edit any movement, manage lists", 2.68, "Admin"),
        ("Track member activity, retire dormant data", 2.14, "Admin"),
        ("Register or join a family by invite code", 1.60, "Owner"),
        ("Recover or change a password", 1.06, "Owner"),
        ("Export the whole family data", 0.56, "Owner"),
    ]
    for name, y, _ in cases:
        ax.add_patch(Ellipse((6.2, y), 4.4, 0.5, facecolor="#eef2ff", edgecolor=HEAD, lw=1.3, zorder=3))
        ax.text(6.2, y, name, ha="center", va="center", fontsize=9.3, color=INK, zorder=4)

    ax_ = 1.5
    actors = [("Viewer", 7.05), ("Member", 5.15), ("Admin", 3.25), ("Owner", 1.35)]
    for label, y in actors:
        ax.text(0.3, y, label, ha="left", va="center", fontsize=10.5, fontweight="bold", color=INK)
        ax.add_patch(Ellipse((ax_, y), 0.36, 0.44, facecolor="white", edgecolor=INK, lw=1.4, zorder=5))
        ax.plot([ax_, ax_], [y - 0.22, y - 0.6], color=INK, lw=1.4, zorder=4)
        ax.plot([ax_ - 0.25, ax_ + 0.25], [y - 0.38, y - 0.38], color=INK, lw=1.4, zorder=4)
        ax.plot([ax_, ax_ - 0.18], [y - 0.6, y - 0.85], color=INK, lw=1.4, zorder=4)
        ax.plot([ax_, ax_ + 0.18], [y - 0.6, y - 0.85], color=INK, lw=1.4, zorder=4)

    # generalisation: Owner -> Admin -> Member -> Viewer, hollow triangle at the parent
    for low, high in ((1.35, 3.25), (3.25, 5.15), (5.15, 7.05)):
        ax.plot([ax_, ax_], [low + 0.24, high - 1.18], color=INK, lw=1.2, zorder=2)
        ax.add_patch(Polygon([(ax_, high - 0.88), (ax_ - 0.16, high - 1.20), (ax_ + 0.16, high - 1.20)],
                             closed=True, facecolor="#f8fafc", edgecolor=INK, lw=1.2, zorder=6))

    actor_y = {"Viewer": 7.05, "Member": 5.15, "Admin": 3.25, "Owner": 1.35}
    for name, y, actor in cases:
        ax.add_patch(FancyArrowPatch((ax_ + 0.32, actor_y[actor]), (4.0, y), arrowstyle="-",
                                     color="#94a3b8", lw=1.0, zorder=1))

    # the database is an external actor: saving a movement includes writing the row
    ax.add_patch(Ellipse((10.75, 3.22), 1.7, 1.0, facecolor="#fff7ed", edgecolor="#b45309", lw=1.3))
    ax.text(10.75, 3.22, "PostgreSQL\n(Supabase)", ha="center", va="center", fontsize=8.6, color="#7c2d12")
    ax.add_patch(FancyArrowPatch((8.45, 3.22), (9.85, 3.22), arrowstyle="-|>", mutation_scale=13,
                                 color="#b45309", lw=1.2, linestyle="--"))
    ax.text(9.15, 3.52, "<<include>>", fontsize=7.8, color="#b45309", ha="center")

    # the auth provider is the second external actor: recovery and sign-in end there
    ax.add_patch(Ellipse((10.75, 1.35), 1.7, 0.9, facecolor="#f0fdfa", edgecolor="#0f766e", lw=1.3))
    ax.text(10.75, 1.35, "Supabase Auth\n(GoTrue)", ha="center", va="center", fontsize=8.6, color="#134e4a")
    ax.add_patch(FancyArrowPatch((8.45, 1.60), (9.95, 1.42), arrowstyle="-|>", mutation_scale=13,
                                 color="#0f766e", lw=1.2, linestyle="--"))
    ax.add_patch(FancyArrowPatch((8.45, 1.06), (9.95, 1.24), arrowstyle="-|>", mutation_scale=13,
                                 color="#0f766e", lw=1.2, linestyle="--"))
    ax.text(9.2, 1.9, "<<include>>", fontsize=7.8, color="#0f766e", ha="center")

    ax.text(0.2, 0.02,
            "A Viewer only reads. A Member also records its own movements. An Admin also edits, limits and manages the family. "
            "An Owner additionally exports the data and is the single owner of the workspace.",
            fontsize=8.2, color=MUTED, va="bottom")

    fig.savefig(os.path.join(IMG, "use_cases.png"), bbox_inches="tight", facecolor=fig.get_facecolor())
    plt.close(fig)


# --------------------------------------------------------------- architecture
def architecture():
    fig, ax = plt.subplots(figsize=(13.2, 5.4), dpi=170)
    ax.set_xlim(0, 13.2)
    ax.set_ylim(0, 5.4)
    ax.axis("off")
    fig.patch.set_facecolor("#f8fafc")

    ax.text(0.2, 5.1, "How the system is built and how data moves through it", fontsize=14,
            fontweight="bold", color=INK)

    W, GAP, TOP, H = 2.3, 0.35, 2.45, 1.65
    xs = [0.2 + i * (W + GAP) for i in range(5)]
    boxes = [
        ("Browser\n\nReact 19 + Vite\nsingle page app", "#eef2ff", HEAD),
        ("Views\n\nDashboard, Transactions,\nBudgets, Reports, Admin", "#eef2ff", HEAD),
        ("Store\n\nReact context, validation,\npermission matrix", "#ecfdf5", "#047857"),
        ("Offline layer\n\nlocalStorage fbt.db.v1\nand the sync outbox", "#fff7ed", "#b45309"),
        ("Supabase\n\nPostgreSQL, 9 tables,\nPostgREST + RLS", "#f5f3ff", BRIDGE),
    ]
    for x, (label, fill, edge) in zip(xs, boxes):
        ax.add_patch(FancyBboxPatch((x, TOP), W, H, boxstyle="round,pad=0.04,rounding_size=0.06",
                                    facecolor=fill, edgecolor=edge, lw=1.6))
        ax.text(x + W / 2, TOP + H / 2, label, ha="center", va="center", fontsize=8.7, color=INK)

    for x1, x2 in zip(xs[:-1], xs[1:]):
        ax.add_patch(FancyArrowPatch((x1 + W + 0.03, TOP + H / 2), (x2 - 0.03, TOP + H / 2),
                                     arrowstyle="-|>", mutation_scale=14, color=LINE, lw=1.5))

    ax.text(6.6, 1.98, "every mutation is validated, applied to the store and persisted locally; the Admin panel can reload the same model from Supabase",
            ha="center", fontsize=8.8, color=MUTED)

    sw, sg = 3.0, 0.3
    steps = [
        "1.  User records\na movement",
        "2.  Rules check amount,\ncategory type, keys",
        "3.  Balance and budget\nposition recalculate",
        "4.  Report answers the\nbusiness question",
    ]
    for i, label in enumerate(steps):
        x = 0.2 + i * (sw + sg)
        ax.add_patch(FancyBboxPatch((x, 0.45), sw, 1.15, boxstyle="round,pad=0.03,rounding_size=0.05",
                                    facecolor="white", edgecolor="#cbd5e1", lw=1.2))
        ax.text(x + sw / 2, 1.02, label, ha="center", va="center", fontsize=8.5, color=INK)
        if i < 3:
            ax.add_patch(FancyArrowPatch((x + sw + 0.02, 1.02), (x + sw + sg - 0.02, 1.02),
                                         arrowstyle="-|>", mutation_scale=12, color="#94a3b8", lw=1.3))

    fig.savefig(os.path.join(IMG, "architecture.png"), bbox_inches="tight", facecolor=fig.get_facecolor())
    plt.close(fig)


erd()
use_cases()
architecture()
print("diagrams written to", IMG)
