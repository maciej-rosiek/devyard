Feature: Pull request feedback

  The pull-request trigger reads the code host, here a fake gh, and moves an
  item in code review back to the build when the checks of its pull request fail.

  Background:
    Given the example team "web" with the workflow "delivery"
    And the fake agent reports:
      | phase      | round | outcome    |
      | specifying | 1     | spec-ready |
      | building   | 1     | built      |
      | reviewing  | 1     | reviewed   |

  Scenario: Failed checks send the item back to the build
    Given the item "DEMO-3" in "ready"
    Then "DEMO-3" waits in "spec-review"
    When a person approves the spec
    Then "DEMO-3" waits in "code-review"
    When the checks of the pull request of "DEMO-3" fail: "unit tests"
    Then "DEMO-3" has the message "Checks failed on https://github.com/acme/acme-web/pull/7: unit tests."
    And "DEMO-3" waits in "code-review"
    And the gate of "DEMO-3" passed 2 times
