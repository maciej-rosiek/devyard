Feature: A restart in the middle of a step

  An agent keeps running when Devyard stops, and the next start picks it up
  and finishes its step, so a restart does not cost the work of the agent.

  Background:
    Given the example team "web" with the workflow "delivery"
    And the fake agent reports:
      | phase      | round | outcome    | waits |
      | specifying | 1     | spec-ready | no    |
      | building   | 1     | built      | yes   |
      | reviewing  | 1     | reviewed   | no    |

  Scenario: Devyard stops hard during a build, and the next start picks up the agent that still runs
    Given the item "DEMO-5" in "ready"
    Then "DEMO-5" waits in "spec-review"
    When a person approves the spec
    And Devyard stops hard while the agent of "DEMO-5" runs "building" round 1
    And Devyard starts again
    And the agent of "building" round 1 finishes
    Then "DEMO-5" waits in "code-review"
    And "DEMO-5" ran 1 "building" step

  Scenario: Devyard stops during a build and leaves the agent running; the agent finishes while Devyard is down
    Given the item "DEMO-6" in "ready"
    Then "DEMO-6" waits in "spec-review"
    When a person approves the spec
    And Devyard stops while the agent of "DEMO-6" runs "building" round 1
    And the agent of "building" round 1 finishes
    And Devyard starts again
    Then "DEMO-6" waits in "code-review"
    And "DEMO-6" ran 1 "building" step
