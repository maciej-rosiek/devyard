Feature: Discovery with an interactive phase

  A person shapes an item with the agent, one turn per message, then says
  "this is it", and the item goes on to the recording of the spec, the gate
  and the review, over HTTP, with a fake agent that resumes its session.

  Background:
    Given the example team "web" with the workflow "discovery"
    And the fake agent reports:
      | phase     | round | outcome  | writes |
      | recording | 1     | recorded | yes    |
      | reviewing | 1     | reviewed |        |

  Scenario: A person shapes an item in two turns and settles it
    Given the item "DEMO-1" in "ready"
    When Devyard works on the items
    Then "DEMO-1" has the message "fake agent answers: the brief"
    When a person writes "Make the header blue" to the agent of "DEMO-1"
    Then "DEMO-1" has the message "fake agent answers: Make the header blue"
    When a person takes the action "settle" on "DEMO-1"
    Then "DEMO-1" waits in "code-review"
    And "DEMO-1" ran 2 "shaping" steps
    And the worktree of "DEMO-1" keeps the record "decided: Make the header blue"

  @ui
  Scenario: A person shapes an item on the item page
    Given the item "DEMO-7" in "ready"
    Then "DEMO-7" has the message "fake agent answers: the brief"
    Given a person opens "DEMO-7" in the web app
    When the person sends "Make the footer green" to the agent
    Then the web app shows the answer "fake agent answers: Make the footer green"
    When the person sends "Make the logo larger" to the agent
    Then the web app shows the answer "fake agent answers: Make the logo larger"
    When the person sends "Move the menu to the left" to the agent
    Then the web app shows the latest answer "fake agent answers: Move the menu to the left" above the composer
    When the person clicks "This is it"
    Then "DEMO-7" waits in "code-review"
