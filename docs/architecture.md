# Architecture

## Project roles

| Action                        | viewer | contributor | maintainer | owner |
| ----------------------------- | :----: | :---------: | :--------: | :---: |
| Read the project and members  |  yes   |     yes     |    yes     |  yes  |
| Create and update issues      |   no   |     yes     |    yes     |  yes  |
| Manage labels                 |   no   |     no      |    yes     |  yes  |
| Change project settings       |   no   |     no      |    yes     |  yes  |
| Add, change or remove members |   no   |     no      |     no     |  yes  |

- Non-members get 404, members with too low a role get 403.
- A project has exactly one owner, its creator. The owner cannot be changed or removed.
- Demo users can only add demo users, and GitHub users can only add GitHub users.
